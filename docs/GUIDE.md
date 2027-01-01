# From a picture to a 3D character

The four big buttons at the top are the stages: **1 Pictures**, **2 Matching views**, **3 Body** and **4 Animations**. Under them are the
steps of the stage you're in. A finished step gets a check mark, and a stage opens once the one it builds on is done; hold the
pointer over a grey one to see what it waits for. You can stop after any step and go on later; everything is kept.

The character in the pictures here is a simple stand-in. The **Guide** button at the top of the page has the same steps in short, the
small question marks on the page explain the control they're next to, and [STUDIO.md](STUDIO.md) explains every setting.

On **Home**, press **New project**, or open a project and press **New task**. Give each character a task of its own.

## 1. Pictures

### Make or add

![Four pictures to choose from, each with a Keep button](guide/1-make.jpg)

1. Describe your character at the right and press **Make 4 pictures**, or press **Add a picture** to use one you have.
2. Press **Keep** on the ones you like. A picture you add is kept already.
3. Press **Go on with what you kept**.

The best picture to start from has one character in it, standing, seen from the front, from head to feet. A weapon or a cape is fine;
you leave those out in the next stage.

### Edit

![Edit, with a picture open](guide/1-edit.jpg)

Fine-tune the design until it looks the way you want:

1. Kept more than one? Click the one you want to go on with, in the row below.
2. Paint over what should be different, say what should be there, and press **Make 4 tries**.
3. Open the best one and press **Use this one**. Do that as often as you like.
4. Press **Done editing**. If the picture was right from the start, press **No changes needed** instead.

## 2. Matching views

This draws your character again from the front, the back and both sides, all in the same pose. The body is shaped from that.

Do you have pictures of the plain body from several sides already? Press **I already have body views** in the first step. It opens the Body
stage, where you choose them.

### Your character

![A box around the character](guide/2-character.jpg)

This step says who is drawn.

1. Drag a box around the character, from head to feet. Everything outside it is left out. Leave out most of a weapon, a cape and any
   lettering too, or they get drawn again. They can become pieces of their own later.
2. **What does the character look like?** One or two sentences, not a name or a life story. Say what is easy to get wrong: age, build, hair,
   and what the outfit is made of. You can leave it empty.
3. **Is anything only on one side?** Name it, such as a metal hand or a tattoo on one arm. Otherwise the AI often puts it on the wrong side
   once it draws the back and the sides. It's the character's own left and right: when they face you, their left is on your right.

### Front view, Back and Both sides

![An open try of the front view](guide/3-front.jpg)

The same four things in each step:

1. Press **Make … front views** (or back views, or pairs of sides).
2. Click the best try. It doesn't have to be perfect.
3. Fix what's small: paint over it and press **Change it** or **Remove it**, move a part, or take a part from another try.
4. Press **Use this front view**. The next step is drawn from it.

Before you press it, look for these:

- **Something changed sides.** That's the most common mistake. Make a few more tries, or fix the part. If only the two sides are the wrong way round, press
  **Swap the two sides**.
- **The heights differ.** **Lines** shows it.
- **The feet or the top of the head are cut off.** Take another try.

![Both sides, with the metal hand on the character's left](guide/3-sides.jpg)

### Plain body and Body views

The same character without the outfit, and then that body from all four sides. **Blank mannequin** is the easiest to shape and to dress
later. Look at the build here: this is what the 3D body follows.

![All the views are ready](guide/4-ready.jpg)

At the end, press **Shape the 3D body**.

## 3. Body

1. **Views.** Say whose body it is, and the height. Golem tells you if one of the views can't be the same body as the others. You can redraw
   that one, use another picture, or go on. Press **Generate 3D bodies**.
2. **Choose a body.** Click the one that is closest to your character.

   ![Bodies to choose from](guide/5-tries.jpg)

3. **Shape it.** Change anything, in any order. **Undo** takes back every step.

   ![Shaping the body](guide/6-shape.jpg)

   - Not sure what's wrong? Press **Pick a part**, click the part that bothers you, and choose from a few versions of it.
   - An outline is off? **Points** pulls it in or out. **Lock points** keeps what's right in its place.
   - Want to push it around by hand? **Grab skin**.
   - Want a number to turn? The sliders are in groups below.
   - **Character overlay** lays your drawing over the body, and **Grid** puts the same squares over both.
   - **Move** shows how the body bends. Look at the shoulders, hips and knees.

4. **Approve.** Press **Approve this body**, then **Download it as GLB**. The skeleton is in the file. Blender, Godot and most other 3D programs
   open it.

This is as far as the 3D part goes for now. The head, hair, clothes and moves of its own come in later versions.

## 4. Animations

**Make it move** makes a five-second video clip that starts from your picture. It doesn't move the 3D body yet, so it only needs the
pictures to be done. Say what should happen and press **Make the clip**.

## When you get stuck

- **← Back to …**, at the top of the right side, goes one step back from wherever you are. **Undo** is at the top of the page.
- Nothing you made is lost when you go back a step, and no stage closes again.
- [When something goes wrong](STUDIO.md#when-something-goes-wrong) has the rest.
