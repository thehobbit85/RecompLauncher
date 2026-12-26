//! Settings → Games and folders → Folder Layout: the folders a new game's own folder goes into inside
//! its library (Nintendo 64/Ocarina of Time/<its own folder>), so the library makes sense outside the
//! launcher too. Only a new install uses it: a game that's installed stays where it is.

use crate::library::{folder_name, same_path, Installed};
use crate::str_of;
use serde_json::Value;
use std::collections::HashSet;
use std::path::{Path, PathBuf};

/// What a folder can be named after. Paired with LAYOUT_PARTS in ui/app.js, which names them.
pub const PARTS: [&str; 3] = ["console", "series", "game"];

/// The longest name a folder gets: every letter counts towards Windows' limit on a whole path.
const LONGEST: usize = 50;

/// Names Windows keeps for devices, whatever comes after a dot in them.
const DEVICES: [&str; 22] = [
    "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
];

/// The folders the layout puts a game in, from the outside in. One the catalog has no name for is
/// left out, so a game it knows nothing about goes right into the library, as without a layout.
pub fn folders(layout: &[String], cat: &Value, entry: &Value) -> Vec<String> {
    layout.iter().map(|part| safe_name(named(part, cat, entry))).filter(|name| !name.is_empty()).collect()
}

fn named<'a>(part: &str, cat: &'a Value, entry: &'a Value) -> &'a str {
    match part {
        "console" => name_in(cat, "origins", str_of(entry, "origin")).unwrap_or(""),
        "series" => series(entry),
        // The store's own name for the game first: its recomps don't all write it the same way.
        "game" => name_in(cat, "titles", str_of(entry, "title")).unwrap_or(str_of(entry, "game")),
        // From a newer launcher.
        _ => "",
    }
}

fn series(entry: &Value) -> &str {
    entry.pointer("/about/series").and_then(Value::as_str).unwrap_or("")
}

fn name_in<'a>(cat: &'a Value, list: &str, id: &str) -> Option<&'a str> {
    let all = cat.get(list)?.as_array()?;
    all.iter().find(|x| str_of(x, "id") == id)?.get("name")?.as_str()
}

/// A name every system takes for a folder. Windows refuses some characters, a dot or a space at the
/// end, and its device names. A dot in front would hide the folder on Linux and a Mac.
fn safe_name(name: &str) -> String {
    let readable = name.replace(": ", " - ").replace([':', '/', '\\', '|'], "-");
    let allowed: String = readable.chars().filter(|c| !"<>\"?*".contains(*c) && !c.is_control()).collect();
    let words = allowed.split_whitespace().collect::<Vec<_>>().join(" ");
    let short: String = words.trim_matches([' ', '.']).chars().take(LONGEST).collect();
    let short = short.trim_end_matches([' ', '.']);
    let before_dot = short.split('.').next().unwrap_or("").trim_end().to_ascii_uppercase();
    if DEVICES.contains(&before_dot.as_str()) {
        return format!("_{short}");
    }
    short.to_string()
}

/// The folder a new game gets in `lib`, and how many of the layout's folders (`above`) it's in.
/// `on` is the player's switch. One an uninstall left there is used again, with the saves in it,
/// whichever way it was installed. Never one that is, is in or holds another game's folder
/// (`others`): a title can be another recomp's folder name, and uninstalling that one would take
/// this game along.
pub fn place(lib: &Path, id: &str, above: &[String], on: bool, others: &[PathBuf]) -> (PathBuf, u8) {
    let own = folder_name(id);
    let usual = (lib.join(&own), 0);
    let sorted = (above.iter().fold(lib.to_path_buf(), |dir, name| dir.join(name)).join(&own), above.len() as u8);
    let order = if on { [sorted, usual.clone()] } else { [usual.clone(), sorted] };
    let free: Vec<&(PathBuf, u8)> = order.iter().filter(|(dir, _)| !others.iter().any(|g| overlap(g, dir))).collect();
    let kept = free.iter().find(|(dir, _)| dir.is_dir());
    kept.or(free.first()).map(|x| (*x).clone()).unwrap_or(usual)
}

/// One of the two is the other or holds it, in any letter case, as most drives see it.
fn overlap(a: &Path, b: &Path) -> bool {
    let low = |p: &Path| PathBuf::from(p.to_string_lossy().to_lowercase());
    let (a, b) = (low(a), low(b));
    a.starts_with(&b) || b.starts_with(&a)
}

/// How many of the layout's folders a game found on disk is in: the ones between its own folder,
/// named after its recomp as the launcher names it, and the library.
pub fn depth_in(libs: &[PathBuf], path: &Path, id: &str) -> u8 {
    let own = path.file_name().is_some_and(|n| n.to_string_lossy().eq_ignore_ascii_case(&folder_name(id)));
    if !own {
        return 0;
    }
    let mut around = path.ancestors().skip(1).take(PARTS.len() + 1);
    around.position(|dir| libs.iter().any(|l| same_path(l, dir))).unwrap_or(0) as u8
}

/// Every name the layout can give a folder, to tell those from the games in a library.
pub fn names(cat: &Value) -> HashSet<String> {
    let list = |key: &str| cat.get(key).and_then(Value::as_array).into_iter().flatten();
    let named = list("origins").chain(list("titles")).map(|x| str_of(x, "name"));
    let of_games = list("apps").flat_map(|a| [str_of(a, "game"), series(a)]);
    named.chain(of_games).map(safe_name).filter(|name| !name.is_empty()).collect()
}

/// The layout's folders a game left (uninstalled, or moved): each one that's empty now goes too.
pub fn tidy(g: &Installed) {
    for dir in g.path.ancestors().skip(1).take(g.layout_depth.into()) {
        // Only an empty folder can be removed this way. A link is the player's own, so it stays.
        if dir.is_symlink() || std::fs::remove_dir(dir).is_err() {
            return;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn cat() -> Value {
        json!({
            "origins": [{ "id": "n64", "name": "Nintendo 64" }, { "id": "xs", "name": "Xbox Series X|S" }],
            "titles": [{ "id": "sky-racer", "name": "Sky Racer: Turbo" }],
            "apps": [
                { "id": "skyport", "origin": "n64", "title": "sky-racer", "game": "SKY RACER - Turbo", "about": { "series": "Sky" } },
                { "id": "skyremake", "origin": "n64", "game": "Sky Racer: Turbo" },
                { "id": "newer", "origin": "xs", "game": "What's Next?" },
                { "id": "unknown", "name": "Unknown" },
            ],
        })
    }

    fn sorted(id: &str, layout: &[&str]) -> String {
        let (cat, layout) = (cat(), layout.iter().map(|x| x.to_string()).collect::<Vec<_>>());
        folders(&layout, &cat, crate::catalog::app(&cat, id).unwrap()).join("/")
    }

    /// An empty folder of the test's own.
    fn folder(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("rl-layout-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    const ABOVE: [&str; 2] = ["Nintendo 64", "Sky Racer"];

    fn placed(lib: &Path, on: bool, others: &[PathBuf]) -> (PathBuf, u8) {
        place(lib, "skyport", &ABOVE.map(String::from), on, others)
    }

    #[test]
    fn a_name_is_made_safe_for_every_system() {
        let cases = [
            ("The Legend of the Sky: Racer's Mask", "The Legend of the Sky - Racer's Mask"),
            ("Sky/Racer \\ Turbo|Max", "Sky-Racer - Turbo-Max"),
            ("Who <Is> \"It\"? *New*", "Who Is It New"),
            ("Sky Racer (Disc 2) [Co-op]", "Sky Racer (Disc 2) [Co-op]"),
            ("Super Sky Bros.", "Super Sky Bros"),
            (".sky//Racer ", "sky--Racer"),
            ("Sky\u{7}Racer", "SkyRacer"),
            ("Pokémon 空", "Pokémon 空"),
            ("Con", "_Con"),
            ("com1.sky", "_com1.sky"),
            ("Console", "Console"),
            ("...", ""),
            ("", ""),
        ];
        for (name, safe) in cases {
            assert_eq!(safe_name(name), safe, "{name}");
        }
    }

    #[test]
    fn a_very_long_name_is_cut_without_a_dot_or_space_at_the_end() {
        let name = format!("{} {}", "é".repeat(LONGEST - 1), "rest of it");
        assert_eq!(safe_name(&name), "é".repeat(LONGEST - 1));
        assert_eq!(safe_name(&"a".repeat(300)).len(), LONGEST);
    }

    #[test]
    fn the_layout_names_folders_from_the_outside_in() {
        assert_eq!(sorted("skyport", &["console", "game"]), "Nintendo 64/Sky Racer - Turbo");
        assert_eq!(sorted("skyport", &["series", "console", "game"]), "Sky/Nintendo 64/Sky Racer - Turbo");
        assert_eq!(sorted("newer", &["game", "console"]), "What's Next/Xbox Series X-S");
    }

    #[test]
    fn recomps_of_one_game_share_its_folder() {
        assert_eq!(sorted("skyport", &["game"]), sorted("skyremake", &["game"]));
    }

    #[test]
    fn what_the_catalog_doesnt_know_makes_no_folder() {
        assert_eq!(sorted("skyremake", &["series", "game"]), "Sky Racer - Turbo");
        assert_eq!(sorted("unknown", &["console", "series", "game"]), "");
        assert_eq!(sorted("skyport", &["made-up", "console"]), "Nintendo 64");
    }

    #[test]
    fn a_new_game_goes_into_the_layouts_folders_when_its_on() {
        let lib = folder("on");
        assert_eq!(placed(&lib, true, &[]), (lib.join("Nintendo 64/Sky Racer/skyport"), 2));
        let _ = std::fs::remove_dir_all(&lib);
    }

    #[test]
    fn a_new_game_goes_right_into_the_library_when_its_off() {
        let lib = folder("off");
        assert_eq!(placed(&lib, false, &[]), (lib.join("skyport"), 0));
        let _ = std::fs::remove_dir_all(&lib);
    }

    #[test]
    fn a_folder_kept_by_an_uninstall_is_used_again() {
        let lib = folder("kept");
        std::fs::create_dir_all(lib.join("skyport")).unwrap();
        assert_eq!(placed(&lib, true, &[]), (lib.join("skyport"), 0));
        std::fs::remove_dir(lib.join("skyport")).unwrap();
        std::fs::create_dir_all(lib.join("Nintendo 64/Sky Racer/skyport")).unwrap();
        assert_eq!(placed(&lib, false, &[]), (lib.join("Nintendo 64/Sky Racer/skyport"), 2));
        let _ = std::fs::remove_dir_all(&lib);
    }

    #[test]
    fn a_new_game_never_goes_into_another_games_folder() {
        let lib = folder("others");
        // Another recomp's own folder, named like the title in other letters.
        assert_eq!(placed(&lib, true, &[lib.join("nintendo 64/sky racer")]), (lib.join("skyport"), 0));
        // And the other way round: a sorted game is in a folder named like this recomp.
        assert_eq!(placed(&lib, false, &[lib.join("SkyPort/other")]), (lib.join("Nintendo 64/Sky Racer/skyport"), 2));
        // One beside it is no trouble.
        assert_eq!(placed(&lib, true, &[lib.join("Nintendo 64/Sky Racer/other")]).1, 2);
        let _ = std::fs::remove_dir_all(&lib);
    }

    #[test]
    fn a_game_found_on_disk_says_how_deep_it_is() {
        let libs = [PathBuf::from("/games")];
        let deep = |path: &str| depth_in(&libs, Path::new(path), "skyport");
        assert_eq!(deep("/games/skyport"), 0);
        assert_eq!(deep("/games/Nintendo 64/Sky Racer/skyport"), 2);
        // The player's own folder, not one the launcher named.
        assert_eq!(deep("/games/Nintendo 64/My Sky Racer"), 0);
        assert_eq!(deep("/elsewhere/Nintendo 64/skyport"), 0);
        assert_eq!(deep("/games/a/b/c/d/skyport"), 0);
    }

    #[test]
    fn only_the_layouts_empty_folders_go() {
        let lib = folder("tidy");
        std::fs::create_dir_all(lib.join("Nintendo 64/Sky Racer")).unwrap();
        std::fs::create_dir_all(lib.join("Nintendo 64/Cave Quest")).unwrap();
        let g = Installed { path: lib.join("Nintendo 64/Sky Racer/skyport"), layout_depth: 2, ..Default::default() };
        tidy(&g);
        assert!(!lib.join("Nintendo 64/Sky Racer").exists());
        assert!(lib.join("Nintendo 64/Cave Quest").is_dir());
        std::fs::remove_dir(lib.join("Nintendo 64/Cave Quest")).unwrap();
        std::fs::create_dir_all(lib.join("Nintendo 64/Sky Racer")).unwrap();
        tidy(&g);
        assert!(lib.is_dir() && !lib.join("Nintendo 64").exists());
        // A game right in the library leaves nothing to tidy, an empty library included.
        tidy(&Installed { path: lib.join("skyport"), ..Default::default() });
        assert!(lib.is_dir());
        let _ = std::fs::remove_dir_all(&lib);
    }
}
