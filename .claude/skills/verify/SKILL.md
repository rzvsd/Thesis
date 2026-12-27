---
name: verify
description: "Check a change to Thesis by running the real app and trying to break it. Use before calling any change to what the app does finished, but not for docs or tests alone."
---

Run everything from `apps/mobile/android`. Use local or test data only: never real customers, payments, messages or live servers.

1. Build: `/opt/gradle/bin/gradle -p design-preview compileKotlin compileTestKotlin`
2. Start: `/opt/gradle/bin/gradle -p design-preview test -PrendersOnly -Pscreens.only='<the screens you changed>'`. It is ready when the pictures are in `design-preview/build/screens`, light and dark: look at them. For the server, run the tests of the feature in `supabase/functions`: they send real requests to the handlers. Stop only what you started.
3. Use the change the way a user would, then try to break it: a company with no numbers, a very long company name, large text on the phone, no connection, the same button tapped twice, going back halfway, an old Deep Dive made before the change.
4. Say what you ran and what it showed. If it did not build or start, give the error. Never say it works without
   having run it.
