## Android selectable text handles

`Text` applies `selectionColor` to the highlight, but unlike `TextInput`,
leaves selection handles at the activity accent. On Android 10 and newer,
tint both range handles with the opaque highlight color. Mutate the drawables
so the tint stays local to the view. Update on both props because Fabric can
apply them in either order, and to pick up theme changes and recycled views.
Older Android versions lack public APIs for these drawables.
