# Hytale animation reference

Hytale animation time uses 60 frames per second: 1 second is 60 frames. Animation files use the `.blockyanim` format and are separate from `.blockymodel` files.

Animation channels include position, quaternion rotation, stretch/scale, and visibility. `hytale_create_visibility_keyframe` creates visibility keyframes. The general keyframe tools support animation channels; `hytale_set_animation_loop` sets the Hytale loop mode (`loop` or `hold`).

Interpolation options include `linear` and `smooth`; use values accepted by the relevant tool schema. Interpolation, duration, loop mode, channels, and keyframe placement depend on the requested animation.

Optional examples:

- A one-second repeating animation spans 60 frames; a walk cycle could place poses at selected points within that span.
- An idle animation might use small position, rotation, or scale changes over a longer duration.
- An attack animation might assign different timing to anticipation, action, and recovery.

These examples do not prescribe a particular animation style or fixed keyframe sequence.
