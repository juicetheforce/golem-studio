// Variety: what makes one try different from the next, beyond its seed. These models draw nearly the same
// picture from the same words whatever the seed, so each try gets a direction of its own added to its request.
//
// Every list has a different length without common factors, so going down them all by seed gives each try in
// a set its own mix, and the same seed with the same settings always gets the same direction again.
// No "her" or "him" in here, and nothing that takes a face away from being an adult's.

const POSE = [
  "standing square to the viewer with the feet wide apart",
  "walking towards the viewer, caught mid-stride",
  "weight on one leg and one hand on the hip",
  "turned three-quarters away and looking back over the shoulder",
  "crouched low with one knee on the ground",
  "sitting back with one leg crossed over the other",
  "leaning forward, about to lunge",
  "one arm stretched out to the side",
  "shoulders thrown back and both arms open",
  "striding sideways across the picture",
  "standing side-on with the chin over the shoulder",
  "one foot up on a low step and an elbow resting on the raised knee",
  "arms folded and leaning back",
  "caught mid-turn with hair and cloth swinging",
  "landing from a jump with the knees bent",
  "reaching one hand towards the viewer",
  "standing tall with both hands resting in front",
];
const CAMERA = [
  "camera low down and looking up",
  "camera at eye level, straight on",
  "camera high up and looking down",
  "camera three-quarters from the left",
  "camera three-quarters from the right",
  "seen in full profile",
  "camera close to the ground and tilted",
];
const MOOD = [
  "a bored look with half-closed eyes",
  "a faint smirk",
  "a cold, level stare",
  "quiet anger with the jaw set",
  "amused, one eyebrow raised",
  "tired and unimpressed",
  "calm, with the eyes closed",
  "lips parted, about to speak",
  "narrow-eyed suspicion",
  "proud, with the chin up",
  "distant, looking past the viewer",
];
const LIGHT = [
  "soft light from the left",
  "strong light from behind that outlines the figure",
  "low, warm evening light",
  "hard light from above with deep shadows",
  "cold, even daylight",
];
const HEAD = [
  "head level and looking straight at the viewer",
  "head tilted back, looking down the nose",
  "head turned a little to the left with the eyes on the viewer",
  "head turned a little to the right with the eyes on the viewer",
  "head tilted to one side",
  "chin lowered, looking up from under the brows",
  "face turned away, looking past the viewer",
];
/** Without this the models turn a woman into a man, or the other way round, when they change the features. */
const SAME_PERSON = "Unless the request says otherwise, still the same sex, age and skin tone as the face in picture 1";
const FEATURES = [
  "a long, narrow adult face with high cheekbones",
  "an oval adult face with a straight nose and level brows",
  "an adult face with full lips and heavy eyelids",
  "an adult face with sharp cheekbones and thin, angled brows",
  "an adult face with wide-set eyes and a slightly hooked nose",
].map((face) => `${face}. ${SAME_PERSON}`);
const DETAIL = [
  "almost no ornament",
  "fine engraved lines",
  "raised edges and seams",
  "worn, with scratches along the edges",
  "small accents in a second colour",
];
const FORM = [
  "fewer, larger pieces with clean surfaces",
  "many small overlapping layers",
  "sharp, angular edges",
  "smooth, rounded shapes",
  "long sweeping lines that follow the body",
  "heavy and thick",
  "light and close-fitting",
];

// For a weapon or prop, which has no pose and no face.
const BUILT = [
  "long and slender",
  "short, thick and heavy",
  "sharp, angular edges",
  "smooth, flowing curves",
  "a few large, simple shapes",
  "many smaller pieces fitted together",
  "one side clearly larger than the other",
];
const LYING = [
  "seen straight on from the side",
  "seen three-quarters from the front",
  "leaning at an angle across the picture",
  "seen a little from above",
];
const LIT = [
  "soft light from the left",
  "low, warm evening light",
  "cold, even daylight",
];

/** For each kind of work: what each step of the slider adds to the one before. Step 0 is the seed alone. */
export const VARIETY = {
  object: [["Shape", BUILT], ["ornament", DETAIL], ["angle", LYING], ["light", LIT]],
  objectClose: [["Light", LIT], ["ornament", DETAIL], ["shape", BUILT]],
  new: [["Pose", POSE], ["camera", CAMERA], ["expression", MOOD], ["light", LIGHT]],
  close: [["Light", LIGHT], ["expression", MOOD], ["pose", POSE]],
  face: [["Where the head and eyes point", HEAD], ["expression", MOOD], ["the face itself", FEATURES]],
  part: [["Finish", DETAIL], ["shape", FORM]],
};

/** What a step changes, in words. */
export function varies(kind, level) {
  const names = VARIETY[kind].slice(0, level).map(([name]) => name);
  if (!names.length) return "Small differences only";
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** Between a request and its direction, so the page can find the direction again in a finished picture. */
export const THIS_ONE = " For this one: ";

/** The direction for one try, to go after its request. Empty at step 0. */
export function direction(kind, level, seed) {
  const picks = VARIETY[kind].slice(0, level).map(([, list]) => list[seed % list.length]);
  return picks.length ? `${THIS_ONE}${picks.join("; ")}.` : "";
}
