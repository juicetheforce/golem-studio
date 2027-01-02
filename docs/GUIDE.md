# From a picture to a 3D character, weapon or prop

On **Home**, press **New project**, or open a project and press **New task**. Golem asks **What do you want to create?** Pick one, give it a name,
and press **Create it**. Give each character, weapon or prop a task of its own.

![Picking what to create](guide/8-create.jpg)

Making a sword, a lamp or a chest? Go to [A weapon or prop](#a-weapon-or-prop). The rest of this page is about a character.

# A character

The five big buttons at the top are the stages: **1 Concept art**, **2 Turnaround**, **3 Body reference**, **4 Base mesh & rig** and
**5 Animation**. Those are the names game studios use, so what you learn here works elsewhere too. Under them are the steps of the stage you're in. A finished step gets a check mark, and a stage opens once the one it builds on is done; hold the
pointer over a grey one to see what it waits for. You can stop after any step and go on later; everything is kept.

The character in the pictures here is a simple stand-in. The **Guide** button at the top of the page has the same steps in short, the
small question marks on the page explain the control they're next to, and [STUDIO.md](STUDIO.md) explains every setting.

## 1. Concept art

The design: how the character looks, before anything is modeled.

### Make or add

![Four pictures to choose from, each with a Keep button](guide/1-make.jpg)

1. Describe your character at the right and press **Make 4 pictures**, or press **Add a picture** to use one you have.
2. Press **Keep** on the ones you like. The next stages work with the pictures you keep. A picture you add is kept already.
3. Nearly there? **Make more like this** makes new pictures that start from that one.
4. Press **Done**.

Do you have a picture of the character's back or side too? Add it here, or keep it: you can use it in the next stage.

The best picture to start from has one character in it, standing, seen from the front, from head to feet. A weapon or a cape is fine;
you leave those out in the next stage.

### Edit

![Edit, with a picture open](guide/1-edit.jpg)

Fine-tune the design until it looks the way you want:

1. Kept more than one? Click the one you want to go on with, in the row below.
2. Paint over what should be different, say what should be there, and press **Make 4 tries**.
3. Open the best one and press **Use this one**. Do that as often as you like.
4. Press **Done editing**. If the picture was right from the start, press **No changes needed** instead.

## 2. Turnaround

A turnaround is the same character drawn from the front, the back and both sides, standing straight with the arms out (an A-pose), at the
same height. It's also called a model sheet. Game studios hand one to their 3D artists to model from.

The row under the picture has the ones you kept. Each view can follow one of them.

### Front view

![A box around the character](guide/2-character.jpg)

1. In the row below, click the picture to draw the front view from.
2. Drag a box around the character, from head to feet. Everything outside it is left out. Leave out most of a weapon, a cape and any
   lettering too, or they get drawn again. They can become pieces of their own later.
3. **What does the character look like?** One or two sentences, not a name or a life story. Say what is easy to get wrong: age, build, hair,
   and what the outfit is made of. You can leave it empty.
4. **Is anything only on one side?** Name it, such as a metal hand or a tattoo on one arm. Otherwise the AI often puts it on the wrong side
   once it draws the back and the sides. It's the character's own left and right: when they face you, their left is on your right.
5. Press **Make the front view**. It draws one picture, which opens when it's done.

![The front view, drawn](guide/3-front.jpg)

6. Not right yet? Press **Try again**, or write what should be different and press **Redraw**. The ones before it are kept.
7. Fix what's small: paint over it and press **Change it** or **Remove it**, move a part, or take a part from another try.
8. Press **Use this front view**. The other views are drawn from it.

Is your own picture already a front view in this pose? Press **Use my picture as it is**, and nothing is drawn.

### Back view and Side views

Each of them follows the views you approved. Nothing is drawn until you press **Make the back view** or **Make the pair of side views**.

![A picture of the back, used for the back view](guide/3-back.jpg)

Do you have a picture of the back? Click it in the row below and drag a box around the character. The back view then follows your picture as
well as the front view. Click it again to go without. For the sides you can use up to two.

Then it goes the same way: **Try again** or **Redraw**, fix what's small, and press **Use this …**. Before you press it, look for these:

- **Something changed sides.** That's the most common mistake. Try again, or fix the part. If only the two sides are the wrong way round, press
  **Swap the two sides**.
- **Both sides face the same way.** The left side should face left and the right side should face right. Press **Turn one around** and choose
  the one that's wrong.
- **The heights differ.** **Lines** shows it.
- **The feet or the top of the head are cut off.** Try again.

![The side views, with the metal hand on the character's left](guide/3-sides.jpg)

## 3. Body reference

The body under the outfit. Modelers make the body first and dress it later, so they need to see it without the clothes.

1. **Plain body:** the same character without the outfit. Say whose body it is, a woman's or a man's: the outfit can hide that.
   **Blank mannequin**, smooth and grey, is the easiest to shape and to dress later. Look at the build:
   this is what the 3D body follows.
2. **Body turnaround:** that body from all four sides, in one picture.

Both work like the views before: make one, try again or redraw, fix what's small, and press **Use this …**.

Do you have pictures of the plain body from several sides already? Press **I already have a body reference**, here or in Front view, and
choose them in the next stage.

![All the pictures are ready](guide/4-ready.jpg)

At the end, press **Make the base mesh**.

## 4. Base mesh & rig

The base mesh is the plain 3D body that everything else is built on. The rig is the skeleton inside that moves it.

1. **Reference.** Say whose body it is, and the height. Golem tells you if one of the views can't be the same body as the others. You can redraw
   that one, use another picture, or go on. Press **Generate 3D bodies**.
2. **Choose a body.** Click the one that is closest to your character.

   ![Bodies to choose from](guide/5-tries.jpg)

3. **Shape it.** Change anything, in any order. **Undo** takes back every step.

   ![Shaping the body](guide/6-shape.jpg)

   - Start with the muscles: open **Muscles** and pull **Definition** until it's as smooth or as cut as your character.
   - Not sure what's wrong? Press **Pick a part**, click the part that bothers you, and choose from a few versions of it. Its muscles are right under them.
   - Does it stand another way than your drawing? Open **Pose** and press **Match the reference**, or press **Joints** and drag an elbow or a knee.
   - An outline is off? **Points** pulls it in or out. **Lock points** keeps what's right in its place.
   - Want to push it around by hand? **Grab skin**.
   - Want a number to turn? The sliders are in groups below.
   - **Character overlay** lays your drawing over the body, and **Grid** puts the same squares over both.

   Then press **Rig this body**.

4. **Rig.** See how the body bends.

   ![Testing the rig](guide/7-rig.jpg)

   - Press the test poses one after another and turn the body. Look at the shoulders, elbows, hips and knees.
   - **Muscle flex** sets how much the muscles bulge.
   - A joint looks too thin, too thick or too sharp? Pick it under **Joint** and change it there.
   - **Bones** shows the skeleton through the skin.
   - All fine as it is? Go straight on.

5. **Approve.** Press **Approve this body**, then **Download it as GLB**. The rig and the seven test moves are in the file. Blender, Godot and most other 3D programs
   open it.

This is as far as the 3D part goes for now. In a studio the next steps are sculpting the details (head, hair, clothes), retopology (a clean,
light version of the model), UVs and baking, and texturing. They come in later versions. Until then you can do them in a program such as
Blender, with the file you downloaded.

## 5. Animation

**Make it move** makes a five-second video clip that starts from your picture. It doesn't move the 3D body yet, so it only needs the
concept art to be done. Say what should happen and press **Make the clip**.

# A weapon or prop

It has three stages: **1 Concept art**, **2 Turnaround** and **3 High poly**. The sword in the pictures is a simple stand-in.

**Do you have a 3D model already?** Press **I already have a 3D model** in Concept art, and go on at [First model](#first-model).

## Concept art of a weapon or prop

This goes the same way as for a character: [make or add](#make-or-add) a picture, press **Keep**, and [edit](#edit) it. The best picture
to start from shows all of the object, from its widest side. It may be in someone's hand; the next stage leaves the person out.

## Turnaround of a weapon or prop

The object by itself, drawn straight on. It's also called an orthographic sheet.

1. **Isolate.** In the row below, click the picture to work from, and drag a box around the object. Say what it is, and describe what's hidden, such as
   a grip under a hand. Press **Make the clean picture**.

   ![A box around the object, and what's hidden](guide/8-isolate.jpg)

2. **Side view.** Say what it's made of, and whether it stands upright, lies level, or stands as it's put down. The 3D model stands the same way. Press **Make the side view**.
3. **Front and top.** Shows how thick it is. Press **Make the front and top view**.

Each one opens when it's drawn: try again or redraw, fix what's small, and press **Use this …**.

## High poly

The detailed 3D model. How many triangles it has doesn't matter yet.

### Blockout

![The blockout next to a person](guide/8-blockout.jpg)

A rough model in plain shapes, made from your drawings. Set **Length in cm**, next to a person or one of your own characters. **Width** and **Thickness**
correct what the drawings got wrong. Press **Size is right**.

### First model

Golem doesn't make the detailed model itself yet. Press **Bring in a GLB file** for one that a service or another 3D program made from your pictures, or press
**Use the blockout** to go on with the rough one. You can bring in several and pick the best.

Under **Stand it up**, turn it until the side view shows its widest side with the top up. Then press **Go on with this one**.

### Parts

![Cutting the model in two](guide/8-parts.jpg)

A part is anything you want to shape by itself, such as the blade and the grip. Click one and give it a name.

- **Cut in two:** the colors show what each half gets. Move the cut with **Where** and **Angle**, then press **Cut here**.
- **Paint:** what you paint over goes to the part you picked.
- **Join it to** makes two parts one again.

Press **Parts are right**. One part is fine too.

### Shape it

![Changing the blade](guide/8-shape.jpg)

Pick a part and change it with the sliders, or press **Grab** and pull the model by hand. What's attached to a part moves along with it. **Drawing** lays
your side view over the model. **Undo** takes back every step. Press **Approve the shape**.

### Approve

Press **Download it as GLB**. The model stands upright in its real size, each part has its name, and the colors and textures of the file you brought in are still
on it. Blender, Godot and most other 3D programs open it.

In a studio the next steps are a light version of the model (low poly), baking, textures, and where a hand holds it. They come in later versions.

# When you get stuck

- **← Back to …**, at the top of the right side, goes one step back from wherever you are. **Undo** is at the top of the page.
- Nothing you made is lost when you go back a step, and no stage closes again.
- [When something goes wrong](STUDIO.md#when-something-goes-wrong) has the rest.
