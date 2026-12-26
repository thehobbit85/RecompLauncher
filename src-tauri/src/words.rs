//! The texts the core shows by itself (the icon by the clock and its menu, notifications), in the
//! launcher's language. The window sends them, keyed by the English, once its language is loaded.

use std::collections::HashMap;
use std::sync::RwLock;

static WORDS: RwLock<Option<HashMap<String, String>>> = RwLock::new(None);

pub fn set(words: HashMap<String, String>) {
    *WORDS.write().unwrap() = Some(words);
}

/// A text in the launcher's language. English until the window has sent its texts, and for one it
/// doesn't send.
pub fn word(key: &str) -> String {
    WORDS.read().unwrap().as_ref().and_then(|w| w.get(key).cloned()).unwrap_or_else(|| key.to_string())
}

/// `word`, with its {name} and the like filled in.
pub fn filled(key: &str, values: &[(&str, &str)]) -> String {
    let mut text = word(key);
    for (name, value) in values {
        text = text.replace(&format!("{{{name}}}"), value);
    }
    text
}
