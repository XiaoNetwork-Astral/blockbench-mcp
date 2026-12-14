# Optional incremental modeling example

For a hinged lid, a group at the hinge gives the lid a pivot that can move independently of the base. Pass that group's UUID as the parent of the lid geometry. Geometry without a parent goes at the Outliner root.

`list_outline` shows the parent relationships. `inspect_spatial_relationships` can check the clearance between the lid and the base. A fixed lid may need neither a separate group nor a moving joint.
