# The studio page

Three buttons: **New concept**, **Show her back** and **Make her walk**. Press **Start** in the
Golem Studio app and the page opens in the browser; **Open the studio page** opens it again. On the
laptop it's `http://10.10.51.45:8188/studio/`. Back to the [README](../README.md).

## Once: get the models

Press **Models** at the top right. It lists what each button needs, about 72 GB in all, and
downloads it with progress. You can download one button's models or everything.

| Button | Model | Download |
|---|---|---|
| New concept | Krea 2 Turbo, 8-bit | about 23 GB |
| Show her back | FLUX.3 Klein, 8-bit (shares its text model with New concept) | about 6 GB more, or 15 GB on its own |
| Make her walk | Wan 2.2 14B with its 4-step add-on | about 44 GB |

**FLUX.3 needs two steps in your browser first**, because its makers only give it to people who
accept their licence:
1. Sign in to Hugging Face and accept the licence on the page the **Models** window links to.
2. If the window says this machine isn't signed in to Hugging Face, make a token with **Read** access
   on the linked page, paste it in the window and press **Sign in**. InvokeAI keeps it on this machine.

Downloads go on in the background, and you can close the window or the browser. Stopping Golem Studio
stops them; after the next start they carry on, or press **Download** again. The files go into
`~/golem-studio-models/invoke/`.

## The three buttons

Each one shows only its own controls and keeps its own results.

| Button | Makes | Controls |
|---|---|---|
| **New concept** | Four pictures in the style of one you choose | Style picture, style strength (0 ignores it, 1 is normal, 2 is the most), prompt, shape, seed |
| **Show her back** | Four views from behind, from a picture of the front | Pictures of her (the front first, up to 10), prompt, shape, seed |
| **Make her walk** | A clip of about five seconds that starts on your picture | Starting picture, prompt, size (480p or 720p), seed |

- **Write prompts in plain sentences**, not the tags older models want. For characters, say how old
  she is, and check the result: these must be clearly adults.
- **Pictures:** choose a file or drop one on its box. In **Show her back**, call them "picture 1",
  "picture 2" and so on in the prompt.
- **Seed:** the number a result starts from. **New each time** gives something different at each
  press. **Keep this one** changes only what you change, which is how to compare two settings. Four
  pictures use four seeds in a row.
- **The first one takes longest**, because the model has to load. Switching between buttons loads
  again.

Click a result to see it large, with its prompt and seed. From there you can save a copy, use it as
the start of another button, or put its settings back.

## Where results go

In `~/Pictures/golem-studio/` with everything else InvokeAI makes, and in its gallery: one board for
each button, with the button's name. Delete them there (**Open the engine**). If you rename a board,
the page starts a new one.

## Licences

- **Krea 2:** free for a company earning less than US$1 million a year.
- **FLUX.3 Klein:** the terms are on the page where you accept them. Read them before you sell
  something made with it.
- **Wan 2.2:** Apache 2.0.

## When something goes wrong

- **A tile says "This one failed":** the reason is on it, and the app's **Logs** has the rest. If the
  graphics card ran out of memory, close other programs that use it, or pick 480p.
- **A download says Hugging Face refused it:** accept the licence with the same account the token
  belongs to, then press **Download** again. In 0.7.0 FLUX.3 always fails this way; newer versions
  fix it. The big Krea, FLUX.3 and Wan files also count if you add the same file by hand (0.8.0 and newer).
- **The page doesn't open:** **Maintenance → Verify** has a line for it.
