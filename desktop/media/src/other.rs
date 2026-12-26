use crate::{Command, Playing};

pub struct Players;

impl Players {
    pub fn new() -> Result<Self, String> {
        Ok(Self)
    }

    pub fn list(&mut self, _own: &dyn Fn(&str) -> bool) -> Result<Vec<Playing>, String> {
        Ok(Vec::new())
    }

    pub fn act(&mut self, _key: &str, _command: Command) -> Result<(), String> {
        Err("This computer has no way to".into())
    }
}
