# Hytale attachment reference

Hytale attachment collections are exportable units with their own texture metadata. The attachment tools can list collections and attachment-piece bones.

`hytale_set_attachment_piece` marks or unmarks a group as an attachment piece. At runtime, an attachment piece connects to a base-model bone with the matching name; matching names are therefore a format compatibility requirement. Names such as `hand_right` in examples are illustrative, not required labels.

The origin and rotation of a piece group determine its attachment transform. Collections can represent different equipment or other separate assets, but their structure and naming depend on the target model.
