//! Installs an APK on each phone adb has, or says what's on it: `cargo run -p leafdesk-mirror --example install -- <adb> <package> [<apk>]`

use leafdesk_mirror::{has, install, start, Adb};

#[tokio::main]
async fn main() -> Result<(), String> {
    let [adb, package, rest @ ..] = &std::env::args().skip(1).collect::<Vec<_>>()[..] else { return Err("Give adb and a package".into()) };
    let adb = Adb::new(adb.into());
    for phone in adb.phones().await? {
        println!("{} ({:?}): {:?}", phone.name, phone.state, has(&adb, &phone.serial, package).await);
        if let Some(apk) = rest.first() {
            let apk = std::fs::read(apk).map_err(|e| e.to_string())?;
            let from = std::time::Instant::now();
            let done = install(&adb, &phone.serial, &apk, |gone| if gone == apk.len() { println!("sent after {:?}", from.elapsed()) }).await;
            println!("{done:?} after {:?}", from.elapsed());
            if done.is_ok() {
                println!("opens: {:?}, now {:?}", start(&adb, &phone.serial, package).await, has(&adb, &phone.serial, package).await);
            }
        }
    }
    adb.stop().await;
    Ok(())
}
