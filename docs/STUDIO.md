# The studio page

From a picture to a 3D character, weapon or prop, in stages: make or add pictures and edit them, draw the turnaround, shape the
3D model, and make short clips. Press **Start** in the Golem Studio app and the page opens in
the browser; **Open the studio page** opens it again. On another computer it's
`http://<address>:8188/studio/`; the app shows the address at the bottom left. Back to the [README](../README.md).

## Once: get the models

Press **Models** at the top right. **Download** gets one set, with progress. The sets share some
models, so together they're about 111 GB, plus 14 GB for the optional one. Models already installed
count, so coming from 0.7.0 you download less.

| Set | Model | Needed for |
|---|---|---|
| Editing, turnaround, quick drafts | FLUX.3 Klein and its request helper | Everything except best-quality new pictures and clips |
| New pictures | MOSS-Image | **Make or add** at **Best quality** |
| Faces | Qwen Image Edit 2511 | A face in **Edit** |
| 4K | 4xNomos2 | **Make it 4K**, and large painted areas |
| Make it move | Wan 2.2 14B with its 4-step add-on | Clips |
| Krea look (optional) | Krea 2 Turbo | The other 3D animated look, and taking the style of a picture |

**Remove** frees a set's space. It keeps what another set still uses, your pictures, and any file
you added yourself.

**FLUX.3 needs two steps in your browser first**, because its makers only give it to people who
accept their licence:
1. Sign in to Hugging Face and accept the licence on the page the **Models** window links to.
2. If the window says this machine isn't signed in to Hugging Face, make a token with **Read** access
   on the linked page, paste it in the window and press **Sign in**. InvokeAI keeps it on this machine.

Downloads go on in the background, and you can close the window or the browser. Stopping Golem Studio
stops them; after the next start they carry on, or press **Download** again. The files go into
`~/golem-studio-models/invoke/`. From a terminal, `golem-studio models` does the same
([NO-DESKTOP.md](NO-DESKTOP.md)).

## Home and projects

The page opens on **Home**: a large picture, your projects, how much there is, and a tip. **Home** at the top left goes
back to it from anywhere.

- **A project** is one game, one person, or whatever you like. Inside it are its **tasks**: a character, a weapon, a test.
  A task holds the pictures, clips, views and 3D body of that one thing, and you only see its own while you work on it.
- **Opening one:** click a project's card to see its tasks, and a task to work on it. A project with only one task opens
  straight into that. The project's name at the top leads back to its tasks, and the list beside it goes to any other task.
- **New project** asks for a name and opens it. **New task**, at the top or among the tasks, adds one to the project.
  Both lead to **What do you want to create?**: a **Character**, or a **Weapon or prop**. It shows the stages that one goes through, and asks only for a name.
  What you pick stays with the task. Every task from before is a character.
  Everything from before there were projects is in **My first project**.
- **Group projects** puts several projects together: pick them, then choose a new project or one that's there already. Each
  becomes a task in it, with everything it had. Up to 0.11.0 every task was a project of its own, so this is how to tidy those up.
- **⋯ on a card:** rename it, choose its cover, move a task to another project, or delete it. Deleting puts the pictures in
  the bin. The very first one can be renamed and moved, but not deleted.
- **Undo** on Home takes back names and moves of projects and tasks, until you make or delete one. In a task it takes back what
  you did there.
- **Moving pictures:** tick them in the strip and press **Move to…**, or beside an open one.
- **Using one from another task**, as a reference or to copy from: the window that asks for a picture has a list of all
  tasks at the top.
- What's being drawn carries on when you open another task or go Home, and lands in the task you asked for it in.
- There's one bin for everything. A picture you take out of it goes into the task that's open.
- **The large picture on Home** changes every ten seconds, through the pictures of all your projects. **Settings** can keep
  it on the newest one, or on one you choose, and turns the tips on or off.
- **Space used** has the pictures and clips (the bin included), the models, the program itself with its earlier version for
  Rollback, and the total. It's added up while you look, so the numbers can take a few seconds. The number of models
  counts the parts some of them need, such as text encoders, as well.

## Getting around

- **Top:** the five stages, with the names game studios use: **1 Concept art**, **2 Turnaround**, **3 Body reference**, **4 Base mesh & rig**
  and **5 Animation**, with how far each one is. A weapon or prop has three: **1 Concept art**, **2 Turnaround** and **3 High poly**. Under
  them are the steps of the stage you're in. A finished step gets a check mark. **Guide**, at the top right, has the steps in
  short; [GUIDE.md](GUIDE.md) has them with pictures.
- **Grey stages and steps** open once the one they build on is done. Hold the pointer over one to see what it waits for. Turnaround and
  Animation need the concept art to be done, Body reference needs the turnaround, and Base mesh & rig needs the body reference, or pictures of
  the body that you have already. Once a stage is open, going back to
  an earlier one doesn't close it, and nothing you made is lost.
- **Opening a task** brings you to the stage you got to.
- **The question marks** explain what a box or button is for.
- What you type in the boxes belongs to the task you're in. Another task has its own words, and a new one starts empty.
- **Middle:** the picture, or the tries of one set. The picture you click is the one on screen, and
  the step you're in works on that one.
- **Below:** your pictures. The ones you keep come first, marked **Kept**; the rest follow, newest first. In Turnaround and Body reference the row has only
  the ones you kept, and a click uses one for the view you're making.
- **Right:** the controls of the step you're in. **← Back to …** above them goes one step back.
- **Back**, at the top, returns to where you were before, in the end to Home. **Undo** and **Redo** cover painting, keeping and deleting.
- **Keep**, on the picture itself, puts it at the front, takes it along to the next stages, and protects it when you clean up. It
  draws nothing; **Make more like this** does, starting from that picture. Pictures you build on or
  download are kept by themselves; press **Kept** to let one go again.

| Keys and mouse | |
|---|---|
| Wheel, `+`, `-` | Zoom |
| Right-drag, or hold Space and drag | Move around |
| `0`, `F` | Whole picture, full screen |
| Arrow left and right | The previous and next try |
| Ctrl+Z, Ctrl+Y | Undo, redo |
| Ctrl+Enter in a text box | Make it |
| Delete, Escape | Delete the open or selected pictures, go back |

## Concept art: Make or add

Describe what you want to see, choose a style, and press **Make 4 pictures**. Or press **Add a picture** for one you already have.
For characters, say how old they are, and check the result: these must be clearly adults.

**Keep** the ones you like: the button is on every picture. A picture you add is kept already. **Done** leads to Edit.

- **Style:** Semi-realistic, Realistic, Anime, 3D animated, Cartoon or Comic book. Each has starting
  words that go in front of your request. You can edit them, and put the original words back.
- **Reference picture**, right under the style: go on from a picture you like. Choose one there, or press
  **Make more like this** beside any open picture. Then say how to use it:
  - **Copy closely:** the same picture, with only the changes you ask for. With nothing in the box you get small
    variations of it. It keeps the picture's own style and shape, so those choices go away.
  - **Same character:** the same design and gear, in a new picture.
  - **Style only:** the colours and finish, for anything you ask for. It needs the Krea set, and a slider says how
    strongly.
- **Best quality** is MOSS-Image, about 50 seconds a picture. **Quick draft** is FLUX.3, about 7. **Copy closely** and
  **Same character** always use FLUX.3.

## Concept art: Edit

Fine-tune the design here. Nothing to change? Press **No changes needed**. Otherwise:

1. Paint over what should change, or let **Pick a piece** paint it for you (below).
2. Say what you want there, in plain sentences.
3. Press the button. You get four tries, each shown whole; **What changed** zooms in on the area. The **How many** slider under the
   button goes from 1 to 16 and says about how long that takes; new pictures and other angles have it
   too, and it stays where you leave it. The tries zoom and move together, and
   **100%** shows one pixel of the picture as one pixel of the screen. You can leave while they're drawn: **See the tries**, under
   the button that started them, brings you back and says how many are done.
4. Open one. **Before and after** puts a slider on it; **Hold to see before** switches. **Use this one** keeps it, and you go on
   editing that one.
5. Press **Done editing** when it looks the way you want. The picture that's open goes on to Turnaround.

**Pick a piece** paints along a thing's own edges, so you don't need a steady hand. Drag a loose box around
it, or click on it; a click where the mouse slips a little is still a click. A box is usually more exact, and for
a click it helps to zoom in on the thing first.
- **It took too much?** Click a painted spot to leave that out, or press **Smaller**. **Bigger** takes more. The
  model makes up to three guesses of different sizes, and these two buttons step through them. They work on the last pick.
- **Each pick adds to what's painted.** For something that disappears behind other things, such as long hair behind
  an arm, pick the bits one after another. **Undo** takes off the last one.
- **Fix up the rest by hand** with **Paint** and **Unpaint**. Very fine strands and see-through things are the likeliest
  to be missed; one rough stroke over them is enough.
- **The first time it asks to download a model** (Segment Anything 2.1, about 0.9 GB, free to use for anything). It
  isn't in the Models window: InvokeAI keeps it with its own small helpers. A bar shows how far it is, and it carries
  on if you close the window.
- It waits its turn if a picture is being drawn.

**To take something out**, paint over it, a little past its edges and with its shadow, and press **Erase
the painted area**. It fills the area in to match what's around it, and ignores what's in the text box.
To put something particular there instead, say so in the box and use the main button.

Only the painted area changes. The rest stays exactly as it was, at the same size.

- **Going on from a result:** **Keep changing the same area** brings your painted area along to the try
  you opened. What you painted on a picture is there again when you come back to it.
- **The request helper** is a small model that writes out your request in the detail FLUX.3 wants. It
  adds about 40 seconds. You can read and edit what it wrote beside the tries, or turn it off.
- **A face:** choose that it's a face, and Qwen draws it instead: **Quick**, or **Best quality** at
  about 2½ minutes a try. **Choose an area to copy from** takes a face, or a material, from any picture.
- **How to redraw it:** **Draw it new** can look completely different. **Keep its shape** holds about the same outline, in another
  material or design. Both hide the old one from the model, because it copies what it can see. So say all it should be: "make
  the boots black" can also give them another design. **Touch it up** lets the model see the old one and makes small fixes only.
  With **Keep its shape**, Variety goes less far, so it can't ask for another shape. With **Touch it up**, and for a face with anything
  but **Draw it new**, it's off, and says so.

## Variety

The models draw nearly the same picture from the same words, even with a different seed. The
**Variety** slider, under **How many**, gives each try something of its own on top of your request.
Every step to the right adds one more thing, and the words beside the slider say which:

| | 1 | 2 | 3 | 4 |
|---|---|---|---|---|
| **Make or add** (starts at 2) | pose | + camera | + expression | + light |
| **A face** (starts at 1) | where the head and eyes point | + expression | + the face itself | |
| **Clothes, gear, anything else** (starts at 0) | finish | + shape | | |

- All the way left, only the seed differs. Use that when your request already says exactly what you want.
- A request that names a pose or a camera angle pulls every try towards it. Leave it out for more variety.
- For a face, **How to redraw it** matters too: with anything but **Draw it new** the old face holds the new one in place.
  The third step keeps the sex, age and skin tone the face had, unless your request says otherwise.
  When you copy from another picture, the third step isn't there, so it stays that face.
- Open a try and click **Prompt used** to see what was different for it. Put that in your own request
  to get more like it.
- With the request helper on, it writes for every try, so each takes about 40 seconds more. If you edit
  what the helper wrote, your words are used as they are and Variety is off for those.
- **Another angle** has no Variety, because the views have to match.

## Turnaround and Body reference

A turnaround is the same character drawn from the front, the back and both sides, standing straight with the arms out (an A-pose) and at the
same height, also called a model sheet. It's what 3D artists model from. The body reference shows the body under the outfit. Both use the **Editing, turnaround, quick drafts** set of models.

**Turnaround**, in the outfit:

1. **Front view**, drawn from the kept picture you click in the row below.
2. **Back view**, drawn from the front view you approved.
3. **Side views**, drawn from the front and the back.

**Body reference**, without the outfit:

1. **Plain body:** say whose body it is, a woman's or a man's: an outfit can hide that. Then choose a **Blank mannequin** (smooth and grey, the
   easiest to shape), a **Mannequin in skin color**, **Underwear**, or **Your own words**.
   Your own words takes any body you describe. What you write isn't checked or blocked; only "adult" is always added. How close it
   comes is up to the drawing model. Base mesh & rig uses the outline alone, so the blank mannequin works just as well for that.
2. **Body turnaround:** the plain body from all four sides in one picture.

**Your own references:** the row below has the pictures you kept. Click one to have the open view follow it, such as your picture of the
back for the back view; **✓ In use** marks it. Click it again to go without. The front always has one, the others can have one, and
Side views can have two. Your pictures are used together with the views you approved, so the character stays the same.

**Before you draw a view:**

- **Draw a box around the character** on each picture of your own. Leave out most of a weapon and any lettering, or they get drawn again.
- **What does the character look like?** is for one or two sentences about what is easy to get wrong: age, build, hair, and what
  the outfit is made of. A name or a life story doesn't help.
- **Is anything only on one side?** Name things such as a metal hand or a tattoo on one arm. Without that they tend to change sides
  in the back and side views. It's the character's own left and right.
- **Use my picture as it is** makes your picture, or what's in its box, the view. Nothing is drawn.

Nothing is drawn until you press **Make the …**. You get one picture, which opens when it's done. Press **Try again** for another, or write what should be
different and press **Redraw**. The ones before it stay: **← Back to the tries** has them all. **The words and pictures it uses** shows
what a view was drawn from, to change it and draw again; in Front view, **Start over** is there too. Fix what's small, and press
**Use this …**. You can go back to any step; what you made later stays. If you try a view again there, the one you chose before stays
in use until you press **Use this …** on the new one. At the end, **Make the base mesh** goes on to the next stage,
and **Download** saves the five pictures.

**I already have a body reference**, in Front view and in Plain body, skips the drawing: it opens Base mesh & rig, where you choose your own
pictures of the plain body.
**Another angle, as one loose picture** makes tries of the same character from behind, from either side or from the front, without
matching them to anything. The request for each angle goes with any character. You can edit it, and **Put the example back** restores it.

**Fixing something small**, so a picture that's nearly right doesn't have to be drawn again:

- **Change or remove:** paint over it, then say what should be there, or press **Remove it**. Only the painted part changes.
  The AI can't see what was there, so describe all of the new part, its colors too. Paint a little past the edges.
- **Move:** draw a loop around a part and drag it. The top dot turns it, the corners resize it. If it leaves a gap in the
  figure, that gets filled in.
- **Take from another try:** choose the try with the better part and paint over that part to bring it in.
- **Redraw one view**, where a picture has more than one: the others stay as they are.
- **Turn one around**, for side views: mirrors one figure in its place, for when it faces the wrong way. Nothing is drawn again. The
  left side should face the left edge of the picture, and the right side the right edge.
- **Swap the two sides:** only changes the names, for when the picture named **Left side** really shows the character's right side. That happens.

**Lines** splits the figure in eight equal parts from head to feet, to compare the views. With more than one figure in a picture it
also says how much their heights differ.

An outfit that is different on the left and the right is the hardest part: look at every view, and expect to fix a few things.
The words of every step can be changed under **The words it uses**; the pose, the plain background and "adult" are always added.

## Base mesh & rig

Turns the body reference into a base mesh: a plain 3D body that everything else is built on, with a rig (the skeleton that moves it) inside, which you change until you like it and then approve. It works for
characters with two arms and two legs. It needs no extra models and no graphics card memory: it runs in the browser of the computer you're sitting at.

1. **Reference.** Choose whether it's a woman's or a man's body, and the height. Golem compares the views and says which one can't be
   the same body as the others. Redraw that one in Body reference, or press **Use another picture** under it. You can go on without
   fixing it, and you can use pictures from somewhere else: one figure on a plain background for each side. **Generate 3D bodies** makes
   the bodies, in about a quarter of a minute.
2. **Choose a body.** A few bodies made from your views, next to your own pictures, and the plain body. Click the one you like best.
   They follow the outline of your pictures, which doesn't show the muscles inside it. **More muscle** already shows some; bring out the rest in the next step.
3. **Shape it.** Change anything, in any order. **Undo** takes back every step.
   **Rig this body** goes on.
4. **Rig.** See how the body bends, and change it where you don't like it. The settings it starts with are good enough to go straight on to **Approve this body**.
5. **Approve.** The body is kept in the task, and **Download it as GLB** saves it with its rig. **← Back to Rig** goes on
   testing, and from there **← Back to Shape it** goes on shaping.

**Ways to change it:**

- **Pick a part:** click the part that bothers you on the body, or choose it under **Part**. You get a few versions of it; click one, and
  set **How much** of it you want. The muscles of that part have a slider each, right under the versions.
- **Points:** dots along the outline. Drag one in or out and the skin around it comes along; **Reach** sets how far. Turn the body
  to get other points. **Lock points**, then click the ones that must stay where they are.
- **Grab skin:** drag any spot on the body. **Size** sets how much comes along.
- **Joints:** drag an elbow, wrist, knee or ankle to change how the body stands. The same sliders are in the group **Pose**, for both sides
  at once or only one. **Match the reference** lets the body stand like the figures in your body reference, and **A-pose** puts it back to the usual
  stance. The shape of the body doesn't change, and the GLB stands the same way.
- **Sliders**, in groups: the build, every part of the body, and under the skin the **Muscles** and the **Bones**.
  **Definition**, at the top of Muscles, goes from smooth to cut for all of them at once. Each muscle has a slider of its own below it: to the right
  there is more of it, and to the left less than the body had.

The muscles begin and end where real ones do, in a simplified form. A man's nipples are in **Chest**: how large, how high and how far apart. All the
way to the left there are none.

**To compare with your pictures:** they stay beside the body and turn with it. Scroll to zoom in and drag to move. **Add a picture**
puts any other one there. **Grid** lays the same squares of 10 cm over the pictures and the body. **Character overlay** lays
the drawn view over the body, in the same pose.

**Move** shows the body in motion, so you can see how it bends before you approve it. Pause and drag the bar to look at one moment.

**How it bends**, in **Rig**. The rig has 53 main bones, which are the ones an animation moves, and 86 helper bones. The helpers move by themselves: they keep joints
from getting thin, spread a turn along the forearm, and let muscles bulge.

- **Test pose:** each one bends some joints as far as they go: **Elbows bent**, **Knees bent**, **Arms up**, **Arms forward**, **Deep squat**, **High kick** and
  **Twist**. Look for skin that gets thin, swells or folds badly. The body holds the pose; **Play** goes into it and back.
- **Bones** shows the skeleton through the skin, main bones in one colour and helpers in the other.
- **Muscle flex:** how much muscles bulge when a joint bends, from not at all to exaggerated.
- **Joint:** pick the shoulder, elbow, wrist, hip, knee or ankle to see it bent. **Fullness** is how thick it stays, and **Fold sharpness** goes from a soft, round
  fold to a tight one. Left and right get the same.
- **Reset** puts all of that back.

**The GLB** has the body, all its bones and the seven moves. Press play on one in Godot and the helpers move too; Idle, Walk, Run and Jumping jacks go round and round.
An animation from somewhere else moves only the main bones. The helpers go along with them, and the body then bends as it would without helpers.
A body approved with an older version gets the new bones when you download it again.

**Keep this one** remembers a version, to go back to or to compare. **Show the first try** shows where you started.

Hair, a face of its own, clothes and the character's own moves come in later steps. Very heavy bodies with a lot of muscle as well can get
sharp folds at the hips; turn down one of the two.

## Turnaround of a weapon or prop

Concept art works the same as for a character, with words and examples for objects. **Take one from another task** there copies a picture, such as one
of a character who holds it. **I already have a 3D model** skips the drawing and opens High poly.

1. **Isolate:** the object by itself, without the person who holds it or anything behind it. Click the picture to work from in the row below, and drag a box
   around the object.
   - **What is it?** One or two sentences about what's easy to get wrong.
   - **What's hidden?** What something is in front of, such as a grip under a hand. It gets filled in.
2. **Side view:** straight on, without perspective.
   - **What is it made of?** For when the picture doesn't show it well.
   - **How should it lie in the picture?** **Upright** suits a sword or a staff, **Level** a crossbow, and **As it's put down** a chest or a lamp. The 3D
     model stands the same way.
3. **Front and top:** both in one picture. They show how thick it is.

The rest works as it does for a character's views: your own references, **Use my picture as it is**, **Try again**, **Redraw**, and fixing something small.

## High poly

The detailed 3D model of a weapon or prop. It needs no extra models and no graphics card memory: it runs in the browser of the computer you're sitting at.

1. **Blockout:** a rough model in plain shapes, made from the side view and the front and top. Studios settle the size with it, because that's hard to change later.
   - **Length in cm** is its longest side. Every 3D model in the task gets that size.
   - **Size it next to** a person of 180 cm, nobody, or any of your characters with a 3D body.
   - **Width** and **Thickness** correct the drawings. Without a front or top view the thickness is a guess, and it says so.
2. **First model:** where the real model comes from. Golem doesn't make it itself yet.
   - **Bring in a GLB file** takes one that was made from your pictures by a service or in another program. Dropping it on the page does the same. It can be up to 200 MB and three million
     triangles. Compressed ones (Draco, Meshopt) can't be read, so export it without compression.
   - **Use the blockout** goes on with the rough model.
   - Bring in as many as you like, and click one to go on with it. **×** takes one out of the list.
   - **Stand it up:** the side view should show its widest side, with the top up. **Upside down**, **Turn around**, **Quarter turn** and **Show another
     side** turn it, and **Straighten** is for a small lean. With a side view drawn, Golem tries to find the right way by itself.
3. **Parts:** anything you want to shape by itself. Click one on the model or in the list to name it. There can be 24.
   - **Cut in two:** **Where** and **Angle** set the cut, and the colors show what each half gets. A piece that hangs past the cut stays with the half it hangs on.
   - **Split loose pieces** makes a part of every piece that isn't attached to the rest. It's only there if the part has any.
   - **Paint:** what you paint over goes to the part you picked. **Brush size** sets how much at once.
   - **Join it to** puts a part together with another one.
4. **Shape it:** change anything, in any order. **Undo** takes back every step.
   - **Sliders** for the part you pick: **Thickness**, **Width**, **Length**, **Size**, **Curl** and **Angle**. What's attached to a part moves along with it. A round part has no
     Width of its own. **The whole model** has Thickness, Width and Height.
   - **Soft joints:** how far around a joint two parts blend into each other when one of them changes.
   - **Grab:** pull the model anywhere. **Size** sets how much comes along.
   - **Reset** puts a part back as it was.
5. **Approve:** the shape is kept in the task, and **Download it as GLB** saves it: upright, in its real size, with 0 at the middle of its bottom, each part under its own name.
   The colors and textures of the file you brought in stay on it.

Above the model: **Side**, **Front**, **Back** and **Top**; **Colors of the file** for a model with colors of its own; and **Drawing**, which lays your side view over it. Drag to turn
the model and scroll to zoom.

The files you bring in are kept in `~/Pictures/golem-studio/3d/`, unchanged. What you do to them is kept with the task. Taking a model out of the list or deleting
the task doesn't delete the file, so you can clean up that folder yourself.

A light version for the game (low poly), baking, textures, and where it's held come in a later version.

## Animation and 4K

- **Make it move:** a clip of about five seconds that starts on this picture, at 480p (about 100
  seconds) or 720p (longer). It's a video and doesn't move the 3D body, so it only needs the concept art to be done.
- **Make it 4K**, beside an open picture: the same picture with its long side at 3840 pixels, in about 15 seconds.

**Seed** is the number a result starts from. A new one each time gives something different; keeping
one changes only what you change, which is how to compare two settings.

## Your pictures

- **The top row** has the pictures you kept or added, each with how many edits were made from it. After the
  line comes a stack for each set of new pictures, named after the start of its prompt. Click a stack to spread it out in the row: exactly the pictures
  it counts, without the ones you kept. Click one to open it, or **Compare all** for the whole set side by side.
- **This picture's family**, right under the editor, is about the picture on screen: what it was made from, and a stack for
  every time you made something from it. Edits are only here, so they don't fill the top row.
- **About this picture**, at the bottom of the right side, has its size, its seed and its file name with **Copy**. That's the
  name it gets when you download it, and its last part is how the file in InvokeAI's folder starts.
- **Edit history**, closed at the bottom of the right side, lists every edit under the picture it was made from,
  back to the first one. Click a line to open it.
- **Keep** one from a stack and it gets its own place in the top row, with its own family.
- Ticking a stack selects all of it except the ones you kept.
- **Download** saves to the computer you're sitting at, full size. It's at the top of
  the right side, next to **Make it 4K** and **Keep**.
  Several at once: **Download all of them** beside a set of tries, or tick pictures in the strip.
- **Add a picture from this computer** brings one in; dropping a file on the page does the same.
- **Delete:** tick pictures in the strip, or press **Select the … I didn't keep**. They go to the bin.
  **Put them all back** returns them; **Empty the bin** deletes them for good.
- The files are in `~/Pictures/golem-studio/` with everything else InvokeAI makes, and in its
  gallery on one board for each task: **Golem Studio** for the first, **Golem Studio: …** with its name (and its project's) for the others, and
  **Golem Studio bin**. Rename them on the page, not there. After going back to 0.11.0 or older every task shows as a project
  of its own again, as "project ▸ task", and nothing is lost. After going back to 0.8.6 or older you only see the first
  project; the others are still there and show again after an upgrade.
- **Pictures from 0.7.0:** **Settings** offers to bring them in.
- Every computer shows the same pictures and colours. **Settings** has three colour sets.

## Licences

Golem Studio itself is under the PolyForm Shield License 1.0.0: the file `LICENSE`, in `~/golem-studio` too. What you make with it is
yours, within the terms of the models below. Read their current terms before you sell something made with a model.

- **FLUX.3 Klein:** the terms are on the page where you accept them.
- **Krea 2:** free for a company earning less than US$1 million a year.
- **MOSS-Image, Qwen Image Edit, Wan 2.2:** Apache 2.0.
- **4xNomos2** by Philip Hofmann: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), so credit
  him. From [his GitHub page](https://github.com/Phhofm/models).
- **The 3D body**, its skeleton and its shapes: from [MakeHuman](https://static.makehumancommunity.org/), CC0, so the body you make is
  yours to use for anything. The test moves are from [Mesh2Motion](https://github.com/scottpetrovic/mesh2motion-app), CC0 too. The 3D view uses three.js (MIT, licence included),
  and the idea of checking the views first comes from [Bloodlathe](https://github.com/Sstobo/bloodlathe).
- **Outfit**, the page's typeface: SIL Open Font License, included next to it.

## When something goes wrong

- **A try says it failed:** the reason is on it, and the app's **Logs** has the rest. If the graphics
  card ran out of memory, close other programs that use it, or pick 480p for a clip.
- **The first one takes longest**, because the model has to load. Changing between kinds of work
  loads again.
- **A download says Hugging Face refused it:** accept the licence with the same account the token
  belongs to, then press **Download** again.
- **The page doesn't open:** **Maintenance → Verify** has a line for it.
