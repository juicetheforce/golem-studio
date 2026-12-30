"""The step behind "Pick a piece" on the studio page: Segment Anything 2.1, with its guesses kept apart.

The model answers a box or a click with three guesses, from a small part to the whole thing. InvokeAI's own
`segment_anything` step merges them, which always gives the biggest. This one uses the same model, from the same
download, and hands back all three, so the page can start with the best one and offer the others. It also takes
clicks that say "not this" (InvokeAI marks those with -1, which the model reads as "no click at all").

lib/studio_server.py loads this once InvokeAI is up; it is registered like any other step.
"""
from typing import Optional

import cv2
import numpy as np
import torch
from PIL import Image

from invokeai.app.invocations.baseinvocation import (BaseInvocation, BaseInvocationOutput, invocation,
                                                     invocation_output)
from invokeai.app.invocations.fields import BoundingBoxField, ImageField, InputField, OutputField
from invokeai.app.invocations.segment_anything import SEGMENT_ANYTHING_MODEL_IDS, SegmentAnythingInvocation
from invokeai.app.services.shared.invocation_context import InvocationContext

MODEL = SEGMENT_ANYTHING_MODEL_IDS["segment-anything-2-large"]


def tidy(mask):
    """Without the specks and pinholes the model leaves where it isn't sure. Anything of some size stays."""
    out = mask.astype(np.uint8)
    out = cv2.morphologyEx(out, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
    for value in (1, 0):
        least = max(16, int(out.sum() * 0.005))
        count, labels, stats, _ = cv2.connectedComponentsWithStats((out == value).astype(np.uint8), connectivity=4)
        small = [i for i in range(1, count) if stats[i, cv2.CC_STAT_AREA] < least]
        out[np.isin(labels, small)] = 1 - value
    return out.astype(bool)


def choose(masks, scores, box=None):
    """The guess to start with. masks: from small to large."""
    if box is None:
        # Clicks: people click the part they mean, so of guesses rated about the same, take the smallest.
        return next(i for i, s in enumerate(scores) if s >= max(scores) - 0.1)
    # Boxes: what lies outside the box counts against a guess.
    left, top, right, bottom = box
    inside = [m[top:bottom, left:right].sum() / max(1, m.sum()) for m in masks]
    return int(np.argmax([s * i for s, i in zip(scores, inside)]))


def within(mask, box):
    """Only what's in the box, or just past its edge: it was drawn loosely."""
    left, top, right, bottom = box
    room = max(2, round(max(right - left, bottom - top) * 0.02))
    out = np.zeros_like(mask)
    area = (slice(max(0, top - room), bottom + room), slice(max(0, left - room), right + room))
    out[area] = mask[area]
    return out


@invocation_output("golem_studio_pick_output")
class PickOutput(BaseInvocationOutput):
    image: ImageField = OutputField(description="The guesses as red, green and blue, from small to large")
    best: int = OutputField(description="Which one to start with: 0, 1 or 2")


@invocation("golem_studio_pick", title="Pick a piece (Golem Studio)", category="segmentation", version="1.0.0", use_cache=False)
class PickInvocation(BaseInvocation):
    """Find the piece in a box or under a click, as three separate guesses."""

    image: ImageField = InputField(description="The picture to look in")
    box: Optional[BoundingBoxField] = InputField(default=None, description="A box around the piece")
    points: list[tuple[int, int, bool]] = InputField(default=[], description="Clicks: x, y, and whether it belongs to the piece")

    @torch.no_grad()
    def invoke(self, context: InvocationContext) -> PickOutput:
        picture = context.images.get_pil(self.image.image_name, mode="RGB")
        box = [self.box.x_min, self.box.y_min, self.box.x_max, self.box.y_max] if self.box else None
        if not box and not self.points:
            raise ValueError("Nothing to look for: give a box or a click.")
        asked = {}
        if box:
            asked["input_boxes"] = [[[float(v) for v in box]]]
        if self.points:
            asked["input_points"] = [[[[float(x), float(y)] for x, y, _ in self.points]]]
            asked["input_labels"] = [[[int(belongs) for _, _, belongs in self.points]]]
        with context.models.load_remote_model(source=MODEL, loader=SegmentAnythingInvocation._load_sam_2_model) as sam:
            model, processor = sam._sam2_model, sam._sam2_processor
            inputs = processor(images=picture, return_tensors="pt", **asked).to(model.device)
            found = model(**inputs, multimask_output=True)
            masks = processor.post_process_masks(found.pred_masks.float().cpu(), inputs["original_sizes"].cpu())[0][0].numpy().astype(bool)
            scores = found.iou_scores[0, 0].float().cpu().tolist()
        order = sorted(range(len(masks)), key=lambda i: masks[i].sum())
        masks, scores = [masks[i] for i in order], [scores[i] for i in order]
        best = choose(masks, scores, box)
        masks = [tidy(within(m, box) if box else m) for m in masks]
        sheet = Image.fromarray((np.stack(masks, axis=-1) * 255).astype(np.uint8), mode="RGB")
        return PickOutput(image=ImageField(image_name=context.images.save(image=sheet).image_name), best=best)
