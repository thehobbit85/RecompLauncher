//! A library folder two PCs use: a network drive, or one that's moved between them. Each PC has its
//! own list of what's installed, so a game one PC updated was still its old release to the other: the
//! same update was offered again, and it cleared the game's folder by the old release's files.
//!
//! So what an install put in a game's folder is written down in the library too, with the game's
//! backups, and each PC goes by the newest. Only what's true of the files: play time, launch options
//! and what Easy Setup did stay each PC's own.

use crate::library::Installed;
use crate::{trail, App};
use serde::{Deserialize, Serialize};
use std::path::{Component, Path, PathBuf};

/// What an install or update put in a game's folder.
#[derive(Debug, Serialize, Deserialize)]
struct Note {
    id: String,
    repo: String,
    /// The system the build is for.
    os: String,
    tag: String,
    version: String,
    asset: String,
    size: u64,
    sha256: String,
    verified: bool,
    from_backup: bool,
    pinned: bool,
    /// With forward slashes, which every system reads.
    files: Vec<String>,
    updated_at: u64,
}

impl Note {
    fn of(g: &Installed) -> Note {
        let slashed = |f: &PathBuf| if cfg!(windows) { f.to_string_lossy().replace('\\', "/") } else { f.to_string_lossy().into_owned() };
        Note {
            id: g.id.clone(),
            repo: g.repo.clone(),
            os: crate::build_os(g).into(),
            tag: g.tag.clone(),
            version: g.version.clone(),
            asset: g.asset.clone(),
            size: g.size,
            sha256: g.sha256.clone(),
            verified: g.verified,
            from_backup: g.from_backup,
            pinned: g.pinned,
            files: g.files.iter().map(slashed).collect(),
            updated_at: g.updated_at,
        }
    }

    /// Whether it says something newer about this very game than this PC knows.
    fn newer_than(&self, g: &Installed) -> bool {
        let same_game = self.id == g.id && self.repo == g.repo && self.os == crate::build_os(g);
        !g.local && same_game && self.updated_at > g.updated_at
    }

    /// Whether its files are all in the game's folder: the next update takes old ones away by them.
    fn stays_inside(&self) -> bool {
        self.files.iter().all(|f| Path::new(f).components().all(|c| matches!(c, Component::Normal(_))))
    }

    /// The game's record, as if this PC had installed that release itself.
    fn onto(self, g: &mut Installed) {
        if !crate::same_tag(&g.tag, &self.tag) {
            // Nothing to go back to from a version that was picked on purpose.
            g.prev_tag = if self.pinned { String::new() } else { g.tag.clone() };
        }
        g.tag = self.tag;
        g.version = self.version;
        g.asset = self.asset;
        g.size = self.size;
        g.sha256 = self.sha256;
        g.verified = self.verified;
        g.from_backup = self.from_backup;
        g.pinned = self.pinned;
        g.files = self.files.into_iter().map(PathBuf::from).collect();
        g.updated_at = self.updated_at;
        // Kept for the release before.
        g.release_file = None;
        g.release_file_for.clear();
        g.ours_file = None;
    }
}

fn file_of(app_dir: &Path, g: &Installed) -> PathBuf {
    crate::backups_dir(app_dir, g).join("installed.json")
}

/// Writes down what's in a game's folder now, for the other PCs that use its library.
pub fn write_down(app_dir: &Path, g: &Installed) {
    if g.local {
        return;
    }
    if let Err(e) = write(&file_of(app_dir, g), &Note::of(g)) {
        trail::note(format!("{}: its release couldn't be written down in its library ({e})", g.id));
    }
}

fn write(file: &Path, note: &Note) -> std::io::Result<()> {
    if let Some(dir) = file.parent() {
        std::fs::create_dir_all(dir)?;
    }
    // Beside it first: another PC never reads half of one.
    let part = file.with_extension("json.part");
    std::fs::write(&part, serde_json::to_vec_pretty(note)?)?;
    std::fs::rename(&part, file)
}

/// The game's folder was deleted: what it held is no longer true.
pub fn forget(app_dir: &Path, g: &Installed) {
    let file = file_of(app_dir, g);
    let _ = std::fs::remove_file(&file);
    // Its folder only goes when it's empty: the game's backups stay.
    let _ = file.parent().map(std::fs::remove_dir);
}

/// What another PC installed in this game's folder since this one last did.
struct Newer {
    note: Note,
    /// The program this PC starts isn't in the new release.
    program_gone: bool,
}

fn newer(app_dir: &Path, g: &Installed) -> Option<Newer> {
    let text = std::fs::read_to_string(file_of(app_dir, g)).ok()?;
    let note: Note = serde_json::from_str(&text).ok()?;
    if !g.path.is_dir() || !note.newer_than(g) || !note.stays_inside() {
        return None;
    }
    let program_gone = g.exe.as_ref().is_some_and(|e| !g.path.join(e).is_file());
    Some(Newer { note, program_gone })
}

fn take_over(st: &App, found: Vec<Newer>) {
    if found.is_empty() {
        return;
    }
    let mut l = st.lib.lock().unwrap();
    for Newer { note, program_gone } in found {
        // Looked at again: this PC may have updated it in the meantime.
        let id = note.id.clone();
        let Some(g) = l.installed.get_mut(&id).filter(|g| note.newer_than(g)) else { continue };
        trail::note(format!("{id}: another PC put {} in its folder, this one had {}", note.tag, g.tag));
        note.onto(g);
        if program_gone {
            // Play looks for it (repick::look_again).
            g.exe = None;
            g.exe_rules = 0;
        }
    }
    drop(l);
    st.save();
}

/// Before Play or an install: the game as another PC left it.
pub fn look(st: &App, id: &str) {
    let g = st.lib.lock().unwrap().installed.get(id).cloned();
    take_over(st, g.and_then(|g| newer(&st.dir, &g)).into_iter().collect());
}

/// Before an update check: every game as another PC left it.
pub async fn look_at_all(st: &App) {
    let games: Vec<Installed> = st.lib.lock().unwrap().installed.values().cloned().collect();
    let dir = st.dir.clone();
    // Off the async threads: a network drive that's away takes a while to say so.
    let found = tokio::task::spawn_blocking(move || games.iter().filter_map(|g| newer(&dir, g)).collect::<Vec<_>>()).await;
    take_over(st, found.unwrap_or_default());
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::library::Library;

    /// Two PCs with one library, and Night Harbor in it.
    struct Two {
        dir: PathBuf,
        /// The game as the first PC has it.
        first: Installed,
        second: App,
    }

    impl Two {
        /// The second PC has v1, installed at 100. The first one put v2 in the folder at 200.
        fn new(test: &str) -> Two {
            let dir = std::env::temp_dir().join(format!("rl-two-pcs-{}-{test}", std::process::id()));
            let _ = std::fs::remove_dir_all(&dir);
            let library = dir.join("library");
            let path = library.join("night-harbor");
            std::fs::create_dir_all(&path).unwrap();
            crate::library::add_library_for_tests(&library);
            std::fs::write(path.join("harbor.exe"), b"program").unwrap();
            let v1 = Installed {
                id: "night-harbor".into(),
                repo: "studio/night-harbor".into(),
                path,
                tag: "v1".into(),
                exe: Some("harbor.exe".into()),
                exe_rules: crate::install::EXE_RULES,
                files: vec!["harbor.exe".into(), "old.dll".into()],
                updated_at: 100,
                ..Default::default()
            };
            let v2 = Installed { tag: "v2".into(), files: vec!["harbor.exe".into(), "data/new.dll".into()], updated_at: 200, ..v1.clone() };
            let mut lib = Library::default();
            lib.installed.insert(v1.id.clone(), v1);
            let second = crate::tests::app_in(&dir.join("second"), lib);
            Two { dir, first: v2, second }
        }

        /// The first PC writes its release down, and the second one looks. -> what that one has now
        fn look(&self) -> Installed {
            write_down(&self.dir.join("first"), &self.first);
            look(&self.second, "night-harbor");
            self.second.lib.lock().unwrap().installed["night-harbor"].clone()
        }

        /// The second PC's own record, changed before it looks.
        fn second_has(&self, change: impl FnOnce(&mut Installed)) {
            change(self.second.lib.lock().unwrap().installed.get_mut("night-harbor").unwrap());
        }
    }

    impl Drop for Two {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.dir);
        }
    }

    #[test]
    fn a_game_updated_on_one_pc_is_that_release_on_the_other() {
        assert_eq!(Two::new("tag").look().tag, "v2");
    }

    /// `install::dropped` takes the old release's files away by this list.
    #[test]
    fn the_next_update_goes_by_the_files_that_are_there() {
        let files = Two::new("files").look().files;
        assert_eq!(files, [PathBuf::from("harbor.exe"), PathBuf::from("data/new.dll")]);
    }

    #[test]
    fn a_program_the_new_release_doesnt_have_is_looked_for_again() {
        let two = Two::new("program");
        two.second_has(|g| g.exe = Some("harbor-v1.exe".into()));
        assert_eq!(two.look().exe, None);
    }

    #[test]
    fn a_program_that_is_still_there_stays() {
        let two = Two::new("same-program");
        two.second_has(|g| g.exe_rules = u8::MAX);
        let now = two.look();
        assert_eq!((now.exe, now.exe_rules), (Some(PathBuf::from("harbor.exe")), u8::MAX));
    }

    #[test]
    fn what_the_player_set_on_a_pc_stays_its_own() {
        let two = Two::new("own");
        two.second_has(|g| {
            g.args = "--windowed".into();
            g.set_up = "v1".into();
        });
        let now = two.look();
        assert_eq!((now.args.as_str(), now.set_up.as_str()), ("--windowed", "v1"));
    }

    #[test]
    fn a_pc_that_updated_last_goes_by_its_own_release() {
        let two = Two::new("newer-here");
        two.second_has(|g| {
            g.tag = "v3".into();
            g.updated_at = 300;
        });
        assert_eq!(two.look().tag, "v3");
    }

    #[test]
    fn another_project_in_the_same_folder_says_nothing_about_this_game() {
        let mut two = Two::new("project");
        two.first.repo = "someone/else".into();
        assert_eq!(two.look().tag, "v1");
    }

    #[test]
    fn a_list_with_a_file_outside_the_game_is_not_used() {
        let mut two = Two::new("outside");
        two.first.files.push("../other-game/save.dat".into());
        assert_eq!(two.look().tag, "v1");
    }

    #[test]
    fn an_uninstalled_games_release_is_forgotten() {
        let two = Two::new("uninstalled");
        write_down(&two.dir, &two.first);
        forget(&two.dir, &two.first);
        assert!(!two.dir.join("library/.backups/night-harbor").exists());
    }
}
