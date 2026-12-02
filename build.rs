use std::{env, fs, path::PathBuf, process::Command};

fn main() {
    println!("cargo::rustc-check-cfg=cfg(bundled_startup_track)");
    println!("cargo::rerun-if-env-changed=KENWOOD_STARTUP_AUDIO");
    let Some(path) = env::var_os("KENWOOD_STARTUP_AUDIO") else {
        return;
    };
    let path = fs::canonicalize(path).expect("KENWOOD_STARTUP_AUDIO must name an audio file");
    let title = path
        .file_stem()
        .and_then(|name| name.to_str())
        .expect("expected a UTF-8 track name");
    println!("cargo::rerun-if-changed={}", path.display());
    if env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows")
        && env::var("CARGO_CFG_TARGET_ENV").as_deref() == Ok("msvc")
    {
        let out = PathBuf::from(env::var_os("OUT_DIR").unwrap());
        // Let the linker carry the recording as raw data, outside LLVM's optimizer.
        fs::copy(&path, out.join("startup.audio")).expect("could not stage the startup track");
        fs::write(out.join("startup.rc"), "37801 RCDATA \"startup.audio\"\n").unwrap();
        let status = Command::new("rc.exe")
            .current_dir(&out)
            .args(["/nologo", "/fo", "startup.res", "startup.rc"])
            .status()
            .expect("personal builds require rc.exe from the Windows SDK on PATH");
        assert!(
            status.success(),
            "Windows audio resource compilation failed"
        );
        println!(
            "cargo::rustc-link-arg-bin=kenwood={}",
            out.join("startup.res").display()
        );
    } else {
        println!("cargo::rustc-env=KENWOOD_AUDIO_PATH={}", path.display());
    }
    println!("cargo::rustc-env=KENWOOD_AUDIO_TITLE={title}");
    println!("cargo::rustc-cfg=bundled_startup_track");
}
