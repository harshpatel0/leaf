//! A card pack's code. On the phone it runs in Android's JavaScript sandbox; here in QuickJS, with the same limits and as
//! little around it: no network, no files, no timers. What it writes to `console` is kept, for whoever is making it.

use std::{
    cell::RefCell,
    rc::Rc,
    time::{Duration, Instant},
};

use rquickjs::{context::EvalOptions, function::Rest, CatchResultExt, CaughtError, Coerced, Context, Function, Object, Runtime};
use serde::Serialize;

const RUN: Duration = Duration::from_secs(2);
const HEAP: usize = 32 * 1024 * 1024;
/// Of what it wrote, so a loop that logs can't fill the window.
const LINES: usize = 100;
const LINE: usize = 500;

#[derive(Debug, Serialize)]
pub struct Ran {
    pub output: String,
    pub logged: Vec<String>,
}

pub fn run(script: &str, most: usize) -> Result<Ran, String> {
    let couldnt = |_| "Its code couldn’t be run.".to_string();
    let runtime = Runtime::new().map_err(couldnt)?;
    runtime.set_memory_limit(HEAP);
    let end = Instant::now() + RUN;
    runtime.set_interrupt_handler(Some(Box::new(move || Instant::now() > end)));
    let context = Context::full(&runtime).map_err(couldnt)?;
    let logged = Rc::new(RefCell::new(Vec::new()));

    let output = context.with(|ctx| {
        let console = Object::new(ctx.clone()).map_err(couldnt)?;
        for name in ["log", "info", "warn", "error", "debug"] {
            let lines = logged.clone();
            let write = Function::new(ctx.clone(), move |said: Rest<Coerced<String>>| {
                let mut lines = lines.borrow_mut();
                if lines.len() < LINES {
                    lines.push(said.0.iter().map(|one| one.0.as_str()).collect::<Vec<_>>().join(" ").chars().take(LINE).collect::<String>());
                }
            });
            console.set(name, write.map_err(couldnt)?).map_err(couldnt)?;
        }
        ctx.globals().set("console", console).map_err(couldnt)?;

        let mut options = EvalOptions::default();
        // Android's isn't strict.
        options.strict = false;
        ctx.eval_with_options::<String, _>(script, options).catch(&ctx).map_err(|e| {
            if Instant::now() > end {
                return "Its code took too long.".to_string();
            }
            let why = match e {
                CaughtError::Exception(e) => e.message().unwrap_or_else(|| "no reason given".into()),
                CaughtError::Value(v) => format!("{v:?}"),
                CaughtError::Error(e) => e.to_string(),
            };
            format!("Its code failed: {}", why.chars().take(300).collect::<String>())
        })
    })?;
    if output.len() > most {
        return Err("Its code failed: Its answer is too big.".into());
    }
    let logged = logged.borrow().clone();
    Ok(Ran { output, logged })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn gives_what_the_script_ends_with() {
        let ran = run("function answer(p) { console.log('asked', p); return '<card/>' }\nanswer('x')", 100).unwrap();
        assert_eq!(ran.output, "<card/>");
        assert_eq!(ran.logged, ["asked x"]);
    }

    #[test]
    fn has_nothing_to_reach_out_with() {
        let ran = run("[typeof fetch, typeof XMLHttpRequest, typeof setTimeout, typeof require, typeof std, typeof os].join()", 100).unwrap();
        assert_eq!(ran.output, ["undefined"; 6].join(","));
    }

    #[test]
    fn a_loop_is_stopped() {
        assert_eq!(run("for (;;) {}", 100).unwrap_err(), "Its code took too long.");
    }

    #[test]
    fn so_is_using_all_the_memory() {
        assert!(run("let a = []; for (;;) a.push(new Array(100000).fill(1));", 100).is_err());
    }

    #[test]
    fn says_what_went_wrong() {
        assert_eq!(run("nothing()", 100).unwrap_err(), "Its code failed: nothing is not defined");
        assert!(run("'abcdef'", 3).is_err());
    }
}
