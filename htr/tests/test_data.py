from transformers import TrOCRProcessor
from gradewise_htr.data import LineDataset, collate


def test_labels_match_pretrained_target_format():
    """TrOCR handwritten checkpoints decode </s> t1..tn </s>: labels must be t1..tn </s> (no <s>)."""
    proc = TrOCRProcessor.from_pretrained("microsoft/trocr-small-handwritten")
    ds = LineDataset([], proc)
    ids = ds.labels_for("Hello world")
    assert ids[0] != proc.tokenizer.bos_token_id
    assert ids[-1] == proc.tokenizer.eos_token_id
    assert proc.tokenizer.decode(ids, skip_special_tokens=True) == "Hello world"


def test_collate_pads_with_ignore_index():
    import torch
    batch = [{"pixel_values": torch.zeros(3, 4, 4), "labels": torch.tensor([5, 2])},
             {"pixel_values": torch.zeros(3, 4, 4), "labels": torch.tensor([7, 8, 9, 2])}]
    out = collate(batch)
    assert out["labels"].tolist() == [[5, 2, -100, -100], [7, 8, 9, 2]]
