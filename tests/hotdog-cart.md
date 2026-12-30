# Hot dog cart on Library Mall

Start at [Library Mall](https://odysa.github.io/madverse/?start=library&mode=walk).
Walk southeast across the plaza toward State Street's 700 block (`x = 100.0, z = 234.0`).
The red-and-yellow striped umbrella and stainless steel push-cart sit on the
south paved edge, facing north toward the open pedestrian promenade.

## Long-range music

A pole-mounted horn speaker plays a looping street-vendor jingle synthesized
into the existing Web Audio `Outdoors` mixer (no external audio file needed).
Visitors can hear it faintly from ~200–240 m away (down State Street, near Red
Gym, or across from Science Hall), clearly as they cross Library Mall (~45 m),
and warm and full beside the counter, with heading-aware stereo panning and
indoor low-pass muffling.

## Grounding and limits

Library Mall and the 700 block of State Street are UW–Madison's longtime
street-vending mall ([City of Madison Mall/Concourse vending](https://www.cityofmadison.com/dpced/economic-development/street-vending/vending-areas/mall-concourse)).
The cart's exact dimensions, striped canopy, menu items, and synthesized
melody are estimates with no real vendor names or trademarks.

Run `node tests/hotdog-cart.mjs` to verify paved placement, ground contact,
collision footprint, path/tree/lamp clearance, LOD 0/1/2 geometry, contact
shadows, and long-range audio attenuation/panning/mute behavior. Also run
`node tests/food-carts.mjs` to confirm the nine existing trailers stay intact.
