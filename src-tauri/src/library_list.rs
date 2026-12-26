//! Settings > Bring Your Games > Your Recomps as a List: the recomps installed here and their
//! versions in a small file, to install the same ones on another PC. Only what a project calls them
//! goes in, never a folder, a name the player gave, or anything about their account.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::{AppHandle, State};

use crate::catalog::{self, Release};
use crate::library::Installed;
use crate::{App, Error};

type Res<T> = Result<T, Error>;

/// Far more than a list of every recomp there is.
const MAX_FILE: u64 = 1_000_000;

#[derive(Debug, PartialEq, Serialize, Deserialize)]
pub struct Line {
    id: String,
    repo: String,
    tag: String,
}

#[derive(Serialize, Deserialize)]
struct List {
    recomps: Vec<Line>,
}

#[tauri::command(async)]
pub fn library_list_save(app: AppHandle, st: State<'_, App>) -> Res<String> {
    let recomps = lines(st.lib.lock().unwrap().installed.values());
    let path = crate::logs_zip::on_desktop("recomps", "json")?;
    let text = serde_json::to_vec_pretty(&List { recomps })?;
    std::fs::write(&path, text).map_err(|e| Error::Msg(format!("Couldn't save the list: {e}")))?;
    // The list is there even when the file manager doesn't open, so that isn't an error.
    let _ = crate::logs_zip::reveal(&app, &path);
    Ok(path.to_string_lossy().into())
}

/// A folder the player added themselves, or one whose version isn't known, is left out: there's
/// no release another PC could get.
fn lines<'a>(installed: impl Iterator<Item = &'a Installed>) -> Vec<Line> {
    installed
        .filter(|g| !g.local && !g.repo.is_empty() && !g.tag.is_empty())
        .map(|g| Line { id: g.id.clone(), repo: g.repo.clone(), tag: g.tag.clone() })
        .collect()
}

#[tauri::command(async)]
pub fn library_list_open(path: PathBuf) -> Res<Vec<Line>> {
    read(&path).ok_or_else(|| Error::Msg("That file isn't a list of recomps.".into()))
}

fn read(path: &Path) -> Option<Vec<Line>> {
    if std::fs::metadata(path).ok()?.len() > MAX_FILE {
        return None;
    }
    let list: List = serde_json::from_slice(&std::fs::read(path).ok()?).ok()?;
    Some(list.recomps).filter(|l| !l.is_empty())
}

/// What a line's version comes to on this PC (see `choices`). Nothing is installed.
#[tauri::command]
pub async fn library_list_version(st: State<'_, App>, id: String, tag: String) -> Res<Value> {
    let cat = catalog::catalog(&st.http, &st.dir, false).await?.data;
    let entry = catalog::app(&cat, &id).ok_or_else(|| Error::Msg("This recomp isn't listed anymore.".into()))?;
    let rels = crate::releases_to_install(&st, entry, &id, None).await?;
    Ok(choices(entry, &rels, &tag, crate::os_for(&st, entry, &id)))
}

/// `there`: that version can be installed here. `checking`: it's newer than the one the store let
/// out. `newest`: an install that names no version finds a build here.
fn choices(entry: &Value, rels: &[Release], tag: &str, os: &str) -> Value {
    let at = |t: &str| rels.iter().position(|r| !r.draft && crate::same_tag(&r.tag_name, t));
    let fits = |r: &Release| crate::can_install(Some(entry), r, os);
    let wanted = at(tag).filter(|i| fits(&rels[*i]));
    let store = crate::catalog_tag_for(entry, os).and_then(|t| at(&t));
    let usual = catalog::latest(rels).and_then(|n| crate::release_to_install(None, false, &crate::store_pick(entry, os, rels), rels, n, fits).ok());
    json!({
        "there": wanted.is_some(),
        "checking": wanted.zip(store).is_some_and(|(w, s)| w < s),
        "newest": usual.is_some_and(|(r, _)| fits(r)),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn installed(id: &str, repo: &str, tag: &str) -> Installed {
        Installed { id: id.into(), name: "A Name of Mine".into(), repo: repo.into(), tag: tag.into(), path: "/home/someone/Games/skyracer".into(), ..Default::default() }
    }

    fn release(tag: &str, file: &str) -> Release {
        serde_json::from_value(json!({ "tag_name": tag, "assets": [{ "name": file, "size": 1, "browser_download_url": format!("https://example.com/{file}") }] })).unwrap()
    }

    #[test]
    fn a_list_has_the_projects_and_versions_and_nothing_of_the_player() {
        let list = List { recomps: lines([installed("skyracer", "made/skyracer", "v1.2")].iter()) };
        let v = serde_json::to_value(&list).unwrap();
        assert_eq!(v, json!({ "recomps": [{ "id": "skyracer", "repo": "made/skyracer", "tag": "v1.2" }] }));
    }

    #[test]
    fn a_list_leaves_out_what_another_pc_could_not_get() {
        let mine = Installed { local: true, ..installed("own-hopper", "made/hopper", "v1") };
        assert!(lines([mine, installed("mazeway", "made/mazeway", "")].iter()).is_empty());
    }

    #[test]
    fn a_saved_list_opens_again_and_another_file_does_not() {
        let d = std::env::temp_dir().join(format!("rl-library-list-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        let saved = lines([installed("skyracer", "made/skyracer", "v1.2")].iter());
        std::fs::write(d.join("list.json"), serde_json::to_vec(&List { recomps: saved }).unwrap()).unwrap();
        std::fs::write(d.join("other.json"), r#"{"name":"skyracer"}"#).unwrap();
        let (list, other) = (read(&d.join("list.json")), read(&d.join("other.json")));
        let _ = std::fs::remove_dir_all(&d);
        assert_eq!(list, Some(vec![Line { id: "skyracer".into(), repo: "made/skyracer".into(), tag: "v1.2".into() }]));
        assert_eq!(other, None);
    }

    #[test]
    fn a_version_of_a_list_is_there_while_its_release_has_a_build_for_this_pc() {
        let rels = [release("v3", "SkyRacer-windows.zip"), release("v2", "SkyRacer-windows.zip"), release("v1", "SkyRacer-macos.zip")];
        let there = |tag: &str| choices(&json!({ "tag": "v3" }), &rels, tag, "windows")["there"] == true;
        assert!(there("v2"));
        assert!(!there("v1"), "only a Mac build");
        assert!(!there("v0"), "taken down");
    }

    #[test]
    fn a_version_newer_than_the_stores_is_still_being_checked() {
        let rels = [release("v3", "SkyRacer-windows.zip"), release("v2", "SkyRacer-windows.zip"), release("v1", "SkyRacer-windows.zip")];
        let checking = |tag: &str| choices(&json!({ "tag": "v2" }), &rels, tag, "windows")["checking"] == true;
        assert!(checking("v3"));
        assert!(!checking("v2"));
        assert!(!checking("v1"));
    }

    #[test]
    fn the_newest_is_offered_only_when_an_install_would_find_it() {
        let rels = [release("v2", "SkyRacer-macos.zip"), release("v1", "SkyRacer-windows.zip")];
        let newest = |entry: Value| choices(&entry, &rels, "v0", "windows")["newest"] == true;
        assert!(newest(json!({})), "v1 has a build for this PC");
        assert!(!newest(json!({ "tag": "v2" })), "the store let out one without");
    }
}
