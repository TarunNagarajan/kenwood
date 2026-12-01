use rodio::{Decoder, Source};
use std::io::Cursor;

#[test]
fn opens_ogg_container_and_decodes_vorbis_audio() {
    // 120 ms of a synthesized 440 Hz sine. Codec support alone cannot open its container.
    let source = Decoder::new(Cursor::new(include_bytes!("fixtures/tone.ogg"))).unwrap();
    assert_eq!(source.channels(), 1);
    let samples: Vec<f32> = source.collect();
    assert!(samples.len() >= 4000);
    assert!(samples.iter().any(|v| v.abs() > 0.05));
}
