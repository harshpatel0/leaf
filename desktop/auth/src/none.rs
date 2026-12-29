use crate::Request;

pub fn name() -> Result<&'static str, String> {
    Err("This computer has no way to check that it’s you".into())
}

pub fn ask(_request: &Request) -> Result<bool, String> {
    name().map(|_| false)
}
