use es_tags::{read, write, ArtistSeparator, Edit};

fn wav() -> Vec<u8> {
    let data = 16000u32;
    let mut b = b"RIFF".to_vec();
    b.extend((36 + data).to_le_bytes());
    b.extend(b"WAVEfmt ");
    b.extend(16u32.to_le_bytes());
    b.extend([1, 0, 1, 0]);
    b.extend(8000u32.to_le_bytes());
    b.extend(16000u32.to_le_bytes());
    b.extend([2, 0, 16, 0]);
    b.extend(b"data");
    b.extend(data.to_le_bytes());
    b.extend(vec![0u8; data as usize]);
    b
}

#[test]
fn every_field_round_trips_through_a_wav_and_repeats_do_not_stack_chunks() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("a.wav");
    std::fs::write(&path, wav()).unwrap();
    let edit = Edit {
        title: Some("T".into()),
        artist: Some("A".into()),
        album: Some("Al".into()),
        genre: Some("G".into()),
        label: Some("L".into()),
        remixer: Some("R".into()),
        original_artist: Some("O".into()),
        composer: Some("C".into()),
        comment: Some("note".into()),
        year: Some(2020),
        track_no: Some(3),
    };
    write(&path, &edit).unwrap();
    write(&path, &edit).unwrap();
    let f = read(&path).unwrap().fields;
    assert_eq!(
        (f.title.as_str(), f.original_artist.as_str(), f.comment.as_str(), f.year, f.track_no),
        ("T", "O", "note", 2020, 3)
    );
    let bytes = std::fs::read(&path).unwrap();
    assert_eq!(bytes.windows(4).filter(|w| w == b"ID3 " || w == b"id3 ").count(), 1);

    write(&path, &Edit { comment: Some(String::new()), year: Some(0), ..Edit::default() }).unwrap();
    let f = read(&path).unwrap().fields;
    assert_eq!((f.comment.as_str(), f.year, f.title.as_str()), ("", 0, "T"));
}

#[test]
fn missing_and_unsupported_files_are_refused() {
    let dir = tempfile::tempdir().unwrap();
    assert!(write(&dir.path().join("none.mp3"), &Edit::default()).is_err());
    let junk = dir.path().join("a.txt");
    std::fs::write(&junk, "hello").unwrap();
    assert!(write(&junk, &Edit::default()).is_err());
}

/// A FLAC header and padding, with no audio frames.
fn flac() -> Vec<u8> {
    let mut bytes = b"fLaC".to_vec();
    bytes.extend([0, 0, 0, 34]);
    bytes.extend([0x10, 0, 0x10, 0, 0, 0, 0, 0, 0, 0]);
    bytes.extend([0x0a, 0xc4, 0x42, 0xf0, 0, 0, 0xac, 0x44]);
    bytes.extend([0u8; 16]);
    bytes.extend([0x81, 0, 0, 4, 0, 0, 0, 0]);
    bytes
}

fn id3v24_frame(id: &[u8; 4], content: &[u8]) -> Vec<u8> {
    let mut frame = id.to_vec();
    frame.extend([0, 0, 0, u8::try_from(content.len()).unwrap(), 0, 0]);
    frame.extend(content);
    frame
}

fn wav_with_id3v24(frames: &[Vec<u8>]) -> Vec<u8> {
    let mut body = frames.concat();
    if body.len() % 2 == 1 {
        body.push(0);
    }
    let mut tag = b"ID3\x04\0\0\0\0\0".to_vec();
    tag.push(u8::try_from(body.len()).unwrap());
    tag.extend(body);
    let mut bytes = wav();
    bytes.extend(b"ID3 ");
    bytes.extend(u32::try_from(tag.len()).unwrap().to_le_bytes());
    bytes.extend(tag);
    let riff_size = u32::try_from(bytes.len() - 8).unwrap();
    bytes[4..8].copy_from_slice(&riff_size.to_le_bytes());
    bytes
}

#[test]
fn a_flac_keeps_each_artist_as_its_own_value() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("a.flac");
    std::fs::write(&path, flac()).unwrap();
    write(&path, &Edit { artist: Some("Skream & Benga; Fred again..;AC/DC".into()), ..Edit::default() }).unwrap();

    let fields = read(&path).unwrap().fields;
    assert_eq!(fields.artists, ["Skream & Benga", "Fred again..", "AC/DC"]);
    assert_eq!(fields.artist(ArtistSeparator::Space), "Skream & Benga Fred again.. AC/DC");
    assert_eq!(fields.artist(ArtistSeparator::Semicolon), "Skream & Benga; Fred again..; AC/DC");

    write(&path, &Edit { title: Some("T".into()), ..Edit::default() }).unwrap();
    assert_eq!(read(&path).unwrap().fields.artists.len(), 3, "another edit must not join the artists");
    write(&path, &Edit { artist: Some(String::new()), ..Edit::default() }).unwrap();
    assert!(read(&path).unwrap().fields.artists.is_empty());
}

#[test]
fn every_artist_in_an_id3v24_tag_is_read() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("a.wav");
    std::fs::write(&path, wav_with_id3v24(&[id3v24_frame(b"TPE1", b"\x03A\0B")])).unwrap();
    assert_eq!(read(&path).unwrap().fields.artists, ["A", "B"]);
}

#[test]
fn itunes_data_is_not_read_as_the_comment() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("a.wav");
    let hidden = id3v24_frame(b"COMM", b"\x03engiTunNORM\0 00000F35 00001335");
    std::fs::write(&path, wav_with_id3v24(std::slice::from_ref(&hidden))).unwrap();
    assert_eq!(read(&path).unwrap().fields.comment, "");

    let written = id3v24_frame(b"COMM", b"\x03eng\0Peak time");
    std::fs::write(&path, wav_with_id3v24(&[hidden, written])).unwrap();
    assert_eq!(read(&path).unwrap().fields.comment, "Peak time");
}

#[test]
fn a_file_that_already_says_the_same_is_not_rewritten() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("a.flac");
    std::fs::write(&path, flac()).unwrap();
    let edit = Edit { title: Some("T".into()), artist: Some("A; B".into()), year: Some(2024), ..Edit::default() };
    write(&path, &edit).unwrap();
    let mut permissions = std::fs::metadata(&path).unwrap().permissions();
    permissions.set_readonly(true);
    std::fs::set_permissions(&path, permissions).unwrap();

    write(&path, &edit).unwrap();
    write(&path, &Edit { artist: Some("A B".into()), ..Edit::default() }).unwrap();
    assert!(write(&path, &Edit { title: Some("Other".into()), ..Edit::default() }).is_err());
}
