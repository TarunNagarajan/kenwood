use std::{
    ffi::OsString,
    fs, io,
    path::{Path, PathBuf},
};

#[derive(Clone)]
pub enum Track {
    File(PathBuf),
    Demo(usize),
}

impl Track {
    pub fn title(&self) -> String {
        match self {
            Self::File(p) => p
                .file_stem()
                .unwrap_or_default()
                .to_string_lossy()
                .into_owned(),
            Self::Demo(i) => {
                ["Midnight Carrier", "Glass Highway", "Last Transmission"][*i].to_owned()
            }
        }
    }
}

pub fn collect(paths: Vec<OsString>) -> io::Result<Vec<Track>> {
    fn visit(path: &Path, explicit: bool, list: &mut Vec<Track>) -> io::Result<()> {
        if path.is_dir() {
            let mut entries = fs::read_dir(path)?.collect::<Result<Vec<_>, _>>()?;
            entries.sort_by_key(|e| e.file_name());
            for e in entries {
                if !e.file_type()?.is_symlink() {
                    visit(&e.path(), false, list)?;
                }
            }
        } else if path.is_file() {
            let ext = path
                .extension()
                .unwrap_or_default()
                .to_string_lossy()
                .to_ascii_lowercase();
            if explicit
                || matches!(
                    ext.as_str(),
                    "wav" | "mp3" | "flac" | "ogg" | "m4a" | "mp4" | "aif" | "aiff"
                )
            {
                list.push(Track::File(path.to_owned()));
            }
        } else if explicit {
            return Err(io::Error::other(format!("Cannot open {}", path.display())));
        }
        Ok(())
    }
    if paths.is_empty() {
        return Ok((0..3).map(Track::Demo).collect());
    }
    let mut list = Vec::new();
    for p in paths {
        visit(Path::new(&p), true, &mut list)?;
    }
    if list.is_empty() {
        return Err(io::Error::other("No playable files found in these folders"));
    }
    Ok(list)
}
