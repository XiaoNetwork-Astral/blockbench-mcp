# Hytale model reference

Hytale character and prop models use different format IDs and block sizes:

- `hytale_character`: 64 pixels per block
- `hytale_prop`: 32 pixels per block

The Hytale format limits a model to 255 nodes. `hytale_validate_model` reports the node count and whether it exceeds this limit.

Hytale-specific cube properties include shading mode (`standard`, `flat`, `fullbright`, or `reflective`) and `double_sided`. `hytale_set_cube_properties` changes these properties, and `hytale_get_cube_properties` reads them. Stretch values are multipliers; `hytale_set_cube_stretch` and `hytale_get_cube_stretch` edit and inspect them. `hytale_create_quad` creates a plane with a selected normal.

The general `create_project`, `add_group`, and `create_cube` tools can be used with Hytale formats. New groups and geometry default to the Outliner root unless a parent is supplied. These are interface facts; this reference does not prescribe a project setup or operation order.

Character textures commonly start at 64×64 pixels and prop textures at 32×32 pixels. Larger resolutions may be used when appropriate. UV coordinates are interpreted relative to the texture resolution.
