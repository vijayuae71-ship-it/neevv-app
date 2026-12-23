# neevv walk-through for Blender

This folder turns your neevv plan into a walk-through video in Blender.

## Files
- house.json: your plan (rooms, floors, windows and doors) exported from neevv.
- neevv_walkthrough.py: the Blender script. It builds walls, windows, doors, floors and ceiling, adds light, walks a camera through the rooms, and renders the frames.

## What you need
- Blender 4.2 or newer (free from blender.org).

## Steps
1. Put house.json and neevv_walkthrough.py in the same folder.
2. Open a terminal in that folder and run a quick test still:

   blender -b -P neevv_walkthrough.py -- --house house.json --out test --still

3. If the still looks right, render the walk-through (120 frames, 960x540):

   blender -b -P neevv_walkthrough.py -- --house house.json --out renders --quality draft

4. For the final video (1920x1080, 360 frames, slower):

   blender -b -P neevv_walkthrough.py -- --house house.json --out renders --quality final

5. Join the frames into a video (needs ffmpeg):

   ffmpeg -framerate 24 -i renders/frame_%04d.png -c:v libx264 -pix_fmt yuv420p walkthrough.mp4

Options: --floors 0,1 includes the first floor. The default is the ground floor only.

## Limits
- Materials are plain colours (paint, tile, wood, glass). No furniture, fittings, plants or people.
- The camera path goes room centre to room centre; it does not avoid furniture.
- This is a preliminary visual for discussion, not a construction drawing.
