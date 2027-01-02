# What's new

One section per version, newest first, in plain words. The app's Updates page shows the sections
newer than what's installed.

## 0.18.0
- A new task asks **What do you want to create?**: a character, or a **weapon or prop**. It shows the stages of each. Everything you made before is a character.
- A weapon or prop has three stages. **Concept art** works as you know it. **Turnaround** draws the object by itself, straight on from the side, the front and the
  top. **High poly** is the 3D model.
- High poly starts with a **Blockout**, a rough model made from your drawings, to settle the size next to a person or one of your own characters.
- **First model** takes a GLB made by a service or another program. Golem doesn't make the detailed model itself yet. You can bring in several and pick the best, or go on
  with the blockout. **I already have a 3D model** goes straight there.
- **Parts** cuts the model into pieces with names, and **Shape it** changes each one with sliders, or by pulling it with the mouse. The GLB you download has the real size, the
  names of the parts, and the colors of the file you brought in.
- The 3D models you bring in are kept in `~/Pictures/golem-studio/3d/`. Golem Studio never deletes them by itself.
- The **Guide** button shows the steps for what you're making.
- A light version for the game, textures, and where a weapon is held come later.

## 0.17.0
- Golem Studio runs on a computer without a desktop. `--no-app` after the installer's name leaves out the app, and updates remember that. The new guide, Without a
  desktop, goes from installing to the first picture. Nothing changes if you use the app.
- Everything the app and the Models window do has a command: `golem-studio models sets`, `download`, `remove` and `sign-in`, and `golem-studio config` for every setting.
- `golem-studio config stay-on yes` keeps it running after you log out, and `start-at-boot yes` starts it with the computer. Both are off unless you turn them on.
- `golem-studio start` and `open` print the address of the studio page.
- The installer says at the start when a system library is missing that InvokeAI needs.

## 0.16.0
- Base mesh & rig has a new step, **Rig**, between Shape it and Approve. Seven test poses show how the body bends, **Bones** shows the skeleton through the skin,
  **Muscle flex** sets how much muscles bulge, and every joint can be made fuller or sharper.
- The body has 86 helper bones that move by themselves, on top of the 53 an animation moves. Raised shoulders no longer swell, a deep squat folds cleanly, forearms turn
  along their whole length, and muscles bulge when a joint bends.
- The GLB has all the bones and the seven test moves, ready to play in Godot. It bends the way it does on the page now.
- Bodies you made before get the new bones by themselves. Nothing has to be done again; download the GLB once more to have them in the file.
- Men have nipples, with sliders in **Chest**. All the way to the left there are none.
- The step at the outside of the elbow and the rough spot at the navel are gone.
- The test move Arms up is called Jumping jacks now, because one of the test poses is Arms up.

## 0.15.1
- Choose a body shows the bodies across the whole width again when you come back from Shape it. They were squeezed into the left third.

## 0.15.0
- Shape it has real muscles: chest, shoulders, upper arms, forearms, belly, back, glutes, thighs and calves, with a slider for each. They begin and end where real ones do.
  **Definition** goes from smooth to cut for all of them at once.
- Forearms are a part of their own. Every part shows its muscles right under its versions, and there is a **More muscle** version for most.
- The body stands in an A-pose. **Joints** lets you drag elbows, wrists, knees and ankles, **Pose** has the sliders, and **Match the reference** lets it stand
  like the figures you drew. The GLB stands the same way.
- The 3D body is finer, so muscles and edges look smooth up close.
- Raised arms lift the shoulders with them, in every move. They used to cave in.
- The panel beside the body scrolls by itself, and the parts are in a dropdown.
- The button that takes you on, such as **Use this front view**, is always in view at the bottom of the panel.
- Plain body asks whose body it is before it draws one. It could be skipped, and then the AI guessed wrong.
- **More muscle**, in Choose a body, starts with visible muscles.
## 0.14.3
- Base mesh & rig cuts your views out whole. On a background that gets darker toward the edges it lost heads, shoulders and parts of the arms, then said
  that a view doesn't match, and made bodies that were too slim. Bodies you haven't picked yet are made again by themselves.
- Hair behind the neck no longer makes the neck of the 3D body too thick, a hand that runs past the edge of the picture no longer bends the arm, and a view where the character only stands a little differently
  is no longer called wrong.
- Back, in Turnaround and Body reference, goes to the step before, and that step lights up. The words and pictures it uses is a button of its own now.

## 0.14.2
- Blank mannequin draws the character's own body as a smooth grey figure. It used to ask for a grey body suit, which hid the build.
  Mannequin in skin color is new.
- Plain body asks whose body it is, a woman's or a man's. An outfit can hide that, so the AI had to guess. Base mesh & rig starts with your answer.
- Short hair stays short in the plain body. Before, everyone got a small bun.
- Remove it and Change it, in Turnaround and Body reference, and Erase the painted area in Edit really take the old part away. The model used to
  see it and draw it again.

## 0.14.1
- Side views ask for the left side facing left and the right side facing right. Before, both often came out facing the same way.
  The body turnaround, Redraw one view and Another angle ask for it too.
- Turn one around, in Side views and Body turnaround, mirrors a side that faces the wrong way. Nothing is drawn again.
- Using your picture of the front or the back for the Side views no longer tells the model that it shows the character from the side.

## 0.14.0
- The stages have the names game studios use: Concept art, Turnaround, Body reference, Base mesh & rig, Animation. Matching views is now
  Turnaround (your character from the front, the back and both sides) and Body reference (the body under the outfit).
- Turnaround can follow your own pictures. The row under the picture shows the ones you kept: click the one this view should follow, such
  as your picture of the back for the back view. Click it again to go without.
- Each view is one picture at a time, and nothing is drawn until you press Make. Press Try again for another one, or write what should be
  different and press Redraw. Is your own picture right already? Use my picture as it is.
- Edit really changes the part you painted. The model used to see the old part and copy it, so every try looked the same. Now it only sees the
  rest, unless you choose Touch it up.
- Keep is on the picture itself, and a question mark says what it does. Use as reference is now called Make more like this.
- Left the screen while pictures are being drawn? See the tries, under the button that started them, brings you back and says how many are done.
- Variety says when it has no effect: in Edit it only works with Draw it new.

## 0.13.0
- Four stages at the top, in order: Pictures, Matching views, Body, Animations. Under them are the steps of the stage you're in,
  with a check mark on the ones that are done. A stage opens once the one it builds on is done, and it stays open when you go back.
- Pictures has two steps. In Make or add you make or bring in pictures and keep the ones you like. In Edit you fine-tune the design, or
  press No changes needed.
- Another angle is now in Matching views, and Make it move in Animations.
- Every step has a button that goes one step back.
- Matching views says what to write in its boxes, and why. The small question marks have the details.
- Already have pictures of the plain body? I already have body views brings them straight to the Body stage.
- Generate 3D bodies, and then Choose a body, replace First tries.
- A task you open again starts at the stage you got to.

## 0.12.0
- A project now holds tasks: a character, a weapon, a test. Home only shows your projects; click one to see its tasks.
- Group projects, on Home, puts projects you already have together into one. Each becomes a task, with everything in it.
- Move a task to another project, or rename it, from the ⋯ on its card. Undo on Home takes it back.
- The buttons at the top show the order: 1 New picture, 2 Matching views, 3 Body. The others are tools you can use at any time.
- Guide, at the top right, has the steps from a picture to a 3D character in short, with a link to a longer one with pictures.
- Every button, example and ready-made request works for any character now. Another angle and Make it move used to describe
  one particular woman in armour, whoever was in your picture.
- What you type belongs to the task you typed it in, and a new task starts with empty boxes.
- Undo pressed right after renaming or grouping projects always takes it back, also on a slow computer.
- Golem Studio has a license now, PolyForm Shield: use it, change it and share it, but not to make a product that competes with it.

## 0.11.0
- Body: a new step that turns the plain views of a character into a 3D body you shape yourself. It first checks that
  the views can be the same body, and names the one that can't. Then it makes a few first tries, and you pick one.
- Change the body in the way that suits you: click a part and choose a version of it, pull points, grab the skin, or use
  sliders. Your pictures, a grid and a see-through overlay of the character are next to it while you work.
- See the body move before you approve it: idle, walk, run, arms up, squat and jump, kick, and sword swings.
- Download the approved body as a GLB file with its skeleton inside, for Blender, Godot and most other programs.
- The new icon: the golem wears its glasses, with a G on top and an S on the side.

## 0.10.0
- Matching views: turns one picture of a character into the same character from the front, the back
  and both sides, first in the outfit and then as a plain body. You approve every picture on the way.
- Small fixes without drawing the whole picture again: change or remove a part, move it, take a part
  from another try, or redraw one of the views.
- "About this picture" shows its file name, with a Copy button. It's the name a download gets.

## 0.9.1
- The guides and the app now describe any computer Golem Studio runs on, not one particular setup.
- The installer's last lines show this computer's real network address. Before, it was a fixed one.
- At the bottom left of the app, the address is labelled "On your network".

## 0.9.0
- One Update button: Maintenance → Updates now brings Golem Studio itself, InvokeAI and everything
  under them to the newest set that was tested together. No more installer by hand.
- Rollback goes back to the whole previous version, not only InvokeAI.
- The large picture on Home goes through all your pictures, a new one every ten seconds. Settings can
  keep it on the newest one, or on one you choose.
- Home shows how many models are installed, and the space the pictures, the models and the program use.
- InvokeAI keeps running while an update downloads and is tested. If that fails, nothing has changed.

## 0.8.7
- A Home page, with your last picture, your projects and a tip.
- Separate projects, each with its own pictures. Everything from before is in the first one.
- A reference picture can come from another project.

## 0.8.6
- Pick a piece takes what you meant, with Smaller and Bigger buttons.
- Reference picture is the first choice in New picture.
- Explanations sit behind a question mark.
