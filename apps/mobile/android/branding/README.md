# Thesis branding

The Thesis icon is a gold seal: a ring engraved like the one on a share certificate, with a serif T in it, on a warm
dark ground. The owner picked it on 25 December 2026.

`scripts/generate_seal_icons.py` draws every file, so do not edit the pictures by hand:

```bash
python3 branding/scripts/generate_seal_icons.py    # needs Pillow
```

| File | Used for |
| --- | --- |
| `app/src/main/res/mipmap-*/ic_launcher_foreground.webp`, `ic_launcher_background.webp` | The icon on the home screen (two layers, 108 dp) |
| `app/src/main/res/drawable/ic_seal_mono.xml` | Themed icons in one colour (drawn by hand, not by the script) |
| `app/src/main/res/mipmap-*/ic_launcher.png`, `ic_launcher_round.png` | The icon in one flat picture |
| `app/src/main/res/drawable-xxhdpi/ic_seal_splash.webp` | The opening screen |
| `app/src/main/res/drawable-*/ic_notification.png` | The white T in the status bar |
| `branding/generated/thesis_play_store_512.png` | The Google Play page |
| `branding/source/thesis_seal_master.png` | A large copy |

The app draws the same seal itself in `ui/screens/ThesisSeal.kt` (first welcome page, end of a Deep Dive build).
Change the script and that file together.
