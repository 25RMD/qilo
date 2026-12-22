# Qilo splash screen: plan (version 2)

## Idea
One continuous camera shot. The ring of the mark is drawn by the real loading progress, filmed from very close. The camera follows its leading edge, pulls back until the whole Q is in frame, then flies through the eye of the Q into the hero. The ring and the hero's wall are the same orange, so the mark becomes the room.

## Storyboard
```
 0%              35%             80%             100%            dive            hero
+----------+    +----------+    +----------+    +----------+    +----------+    +----------+
| |#|      |    |  ####\\   |    |   .--    |    |   .--.   |    |##########|    |Post-    |
| |#|      |    |     \\##\\ |    |  (       |    |  (    )  |    |###/**\\###|    | quantum  |
| |#|      |    |      |## |    |  (    )  |    |   '--'== |    |###\\**/###|    |   /**\\   |
| 4        |    | 35       |    | 80       |    | 100      |    |########==|    |  [====]  |
+----------+    +----------+    +----------+    +----------+    +----------+    +----------+
 extreme         camera tracks   pulls back      plate slides    through the     set settles,
 close-up        the edge                        in, knock       eye             words arrive
```

## Rules
- **Honest progress.** The ring and the number follow real steps: fonts 25, 3D engine 55, sculpture compiled 80, first frame drawn 92, thumbnails ready 100.
- **On screen first.** The script is inlined into the page. Drawing runs on its own thread, so 3D start-up cannot freeze it. Browsers without that feature draw it on the main thread.
- **Every arrival and every refresh.** Moving between pages inside the site, or going back, skips it. It always opens at the top of the page.
- **Never holds anyone.** It completes itself at 7 seconds. Without script it never appears. Reduced motion gets a still mark and a fade. Screen readers hear "Loading Qilo".

## Motion
| Moment | Time | Motion |
|---|---|---|
| Track and pull back | while loading | exponential zoom, eased by progress, with a slow drift |
| Number | while loading | Anybody, weight 100 to 900, ink where it crosses the ring |
| Plate | 260 ms | slides in from the right and locks; the frame takes a small knock |
| Hold | 300 ms | the whole mark, still |
| Dive | 1,150 ms | constant-rate zoom through the eye with a slight roll |
| Hero | 1,900 ms | feathers assemble inside the eye while the set rushes up and settles |
| Words | from 750 ms into the dive | header, headline, figures and thumbnails rise in turn |

## Files
`web/partials/splash.js` (the film), `web/src/splash.ts` (progress), `enter()` in `web/src/home.ts` (the hero's arrival).

## Pacing (added 20 December 2026)

1. Close-up, about 1 to 2 s: the blade of the ring grows slowly while the 3D set loads, compiles and draws its first frame. Coming shapes are rehearsed ink on ink.
2. Sweep: at 90% progress the graphics chip is free, so the ring closes at full speed as the camera pulls back.
3. Lock and dive, as before. A late frame holds the shot and never skips ahead.
