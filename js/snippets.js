/* mltype — built-in snippet bank.
   Every snippet: 4-space indents, no tabs, no triple-quoted strings
   (keeps the keystroke compiler's line scanner simple).
   size: "drill" = short muscle-memory burst, "full" = complete pattern. */

const CATEGORY_ORDER = ["setup", "data", "model", "train", "eval", "optim", "amp", "ckpt", "league", "custom"];

const SNIPPETS = [

  /* ---------------- setup ---------------- */

  {
    id: "imports-core", title: "core imports", cat: "setup", size: "drill",
    code: `import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
from torch.utils.data import Dataset, DataLoader`,
  },
  {
    id: "seed-everything", title: "seed everything", cat: "setup", size: "full",
    code: `def seed_everything(seed=42):
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    torch.cuda.manual_seed_all(seed)
    torch.backends.cudnn.deterministic = True
    torch.backends.cudnn.benchmark = False`,
  },
  {
    id: "device-setup", title: "device setup", cat: "setup", size: "drill",
    code: `device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
model = Net().to(device)`,
  },
  {
    id: "param-count", title: "count parameters", cat: "setup", size: "drill",
    code: `n_params = sum(p.numel() for p in model.parameters() if p.requires_grad)
print(f"trainable params: {n_params:,}")`,
  },
  {
    id: "cuda-cleanup", title: "free gpu memory", cat: "setup", size: "drill",
    code: `del model, optimizer
gc.collect()
torch.cuda.empty_cache()`,
  },

  /* ---------------- data ---------------- */

  {
    id: "dataset-tabular", title: "tabular Dataset", cat: "data", size: "full",
    code: `class TabularDataset(Dataset):
    def __init__(self, X, y=None):
        self.X = torch.as_tensor(X, dtype=torch.float32)
        self.y = None if y is None else torch.as_tensor(y, dtype=torch.float32)

    def __len__(self):
        return len(self.X)

    def __getitem__(self, idx):
        if self.y is None:
            return self.X[idx]
        return self.X[idx], self.y[idx]`,
  },
  {
    id: "dataset-image", title: "image Dataset", cat: "data", size: "full",
    code: `class ImageDataset(Dataset):
    def __init__(self, paths, labels, transform=None):
        self.paths = paths
        self.labels = labels
        self.transform = transform

    def __len__(self):
        return len(self.paths)

    def __getitem__(self, idx):
        img = np.load(self.paths[idx])
        if self.transform is not None:
            img = self.transform(img)
        x = torch.from_numpy(img).float()
        y = torch.tensor(self.labels[idx]).long()
        return x, y`,
  },
  {
    id: "dataloaders", title: "DataLoader setup", cat: "data", size: "full",
    code: `train_loader = DataLoader(
    train_ds,
    batch_size=64,
    shuffle=True,
    num_workers=2,
    pin_memory=True,
    drop_last=True,
)
val_loader = DataLoader(val_ds, batch_size=128, shuffle=False)`,
  },
  {
    id: "collate-pad", title: "padding collate_fn", cat: "data", size: "full",
    code: `def pad_collate(batch):
    xs, ys = zip(*batch)
    lengths = torch.tensor([len(x) for x in xs])
    xs = nn.utils.rnn.pad_sequence(xs, batch_first=True)
    ys = torch.stack(ys)
    return xs, lengths, ys`,
  },
  {
    id: "weighted-sampler", title: "weighted sampler", cat: "data", size: "full",
    code: `counts = np.bincount(labels)
weights = 1.0 / counts[labels]
sampler = WeightedRandomSampler(
    torch.as_tensor(weights, dtype=torch.double),
    num_samples=len(labels),
    replacement=True,
)`,
  },
  {
    id: "train-val-split", title: "train/val split", cat: "data", size: "drill",
    code: `idx = np.random.permutation(len(X))
n_val = int(0.2 * len(X))
val_idx, train_idx = idx[:n_val], idx[n_val:]`,
  },

  /* ---------------- model ---------------- */

  {
    id: "mlp", title: "MLP module", cat: "model", size: "full",
    code: `class MLP(nn.Module):
    def __init__(self, in_dim, hidden=256, out_dim=1, p=0.2):
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(in_dim, hidden),
            nn.BatchNorm1d(hidden),
            nn.ReLU(),
            nn.Dropout(p),
            nn.Linear(hidden, hidden),
            nn.ReLU(),
            nn.Linear(hidden, out_dim),
        )

    def forward(self, x):
        return self.net(x).squeeze(-1)`,
  },
  {
    id: "conv-block", title: "conv block", cat: "model", size: "full",
    code: `class ConvBlock(nn.Module):
    def __init__(self, c_in, c_out, k=3, s=1):
        super().__init__()
        self.conv = nn.Conv2d(c_in, c_out, k, s, padding=k // 2, bias=False)
        self.bn = nn.BatchNorm2d(c_out)
        self.act = nn.ReLU(inplace=True)

    def forward(self, x):
        return self.act(self.bn(self.conv(x)))`,
  },
  {
    id: "small-cnn", title: "small CNN", cat: "model", size: "full",
    code: `class SmallCNN(nn.Module):
    def __init__(self, n_classes=10):
        super().__init__()
        self.features = nn.Sequential(
            ConvBlock(3, 32),
            ConvBlock(32, 64),
            nn.MaxPool2d(2),
            ConvBlock(64, 128),
            nn.AdaptiveAvgPool2d(1),
        )
        self.head = nn.Linear(128, n_classes)

    def forward(self, x):
        x = self.features(x).flatten(1)
        return self.head(x)`,
  },
  {
    id: "self-attention", title: "self-attention block", cat: "model", size: "full",
    code: `class SelfAttention(nn.Module):
    def __init__(self, dim, n_heads=8):
        super().__init__()
        self.attn = nn.MultiheadAttention(dim, n_heads, batch_first=True)
        self.norm = nn.LayerNorm(dim)

    def forward(self, x, mask=None):
        h, _ = self.attn(x, x, x, key_padding_mask=mask)
        return self.norm(x + h)`,
  },
  {
    id: "transformer-block", title: "transformer block", cat: "model", size: "full",
    code: `class TransformerBlock(nn.Module):
    def __init__(self, dim, n_heads=8, mlp_ratio=4, p=0.1):
        super().__init__()
        self.norm1 = nn.LayerNorm(dim)
        self.attn = nn.MultiheadAttention(dim, n_heads, dropout=p, batch_first=True)
        self.norm2 = nn.LayerNorm(dim)
        self.mlp = nn.Sequential(
            nn.Linear(dim, mlp_ratio * dim),
            nn.GELU(),
            nn.Linear(mlp_ratio * dim, dim),
            nn.Dropout(p),
        )

    def forward(self, x):
        a = self.norm1(x)
        x = x + self.attn(a, a, a, need_weights=False)[0]
        return x + self.mlp(self.norm2(x))`,
  },
  {
    id: "lstm-model", title: "embedding + LSTM", cat: "model", size: "full",
    code: `class SeqModel(nn.Module):
    def __init__(self, vocab, dim=128, hidden=256, n_classes=2):
        super().__init__()
        self.emb = nn.Embedding(vocab, dim, padding_idx=0)
        self.lstm = nn.LSTM(dim, hidden, batch_first=True, bidirectional=True)
        self.head = nn.Linear(2 * hidden, n_classes)

    def forward(self, x):
        h, _ = self.lstm(self.emb(x))
        return self.head(h.mean(dim=1))`,
  },
  {
    id: "init-weights", title: "weight init", cat: "model", size: "full",
    code: `def init_weights(m):
    if isinstance(m, nn.Linear):
        nn.init.xavier_uniform_(m.weight)
        if m.bias is not None:
            nn.init.zeros_(m.bias)

model.apply(init_weights)`,
  },
  {
    id: "freeze-backbone", title: "freeze backbone", cat: "model", size: "drill",
    code: `for p in model.backbone.parameters():
    p.requires_grad = False
model.head.requires_grad_(True)`,
  },

  /* ---------------- train ---------------- */

  {
    id: "step-core", title: "the step", cat: "train", size: "drill",
    code: `optimizer.zero_grad()
loss = loss_fn(model(xb), yb)
loss.backward()
optimizer.step()`,
  },
  {
    id: "train-epoch", title: "train epoch fn", cat: "train", size: "full",
    code: `def train_epoch(model, loader, optimizer, loss_fn):
    model.train()
    total = 0.0
    for xb, yb in loader:
        xb, yb = xb.to(device), yb.to(device)
        optimizer.zero_grad()
        loss = loss_fn(model(xb), yb)
        loss.backward()
        optimizer.step()
        total += loss.item() * len(xb)
    return total / len(loader.dataset)`,
  },
  {
    id: "fit-loop", title: "fit loop + best save", cat: "train", size: "full",
    code: `best = float("inf")
for epoch in range(n_epochs):
    train_loss = train_epoch(model, train_loader, optimizer, loss_fn)
    val_loss = evaluate(model, val_loader, loss_fn)
    scheduler.step()
    if val_loss < best:
        best = val_loss
        torch.save(model.state_dict(), "best.pt")
    print(f"epoch {epoch}: train {train_loss:.4f} val {val_loss:.4f}")`,
  },
  {
    id: "grad-accum", title: "gradient accumulation", cat: "train", size: "full",
    code: `optimizer.zero_grad()
for i, (xb, yb) in enumerate(loader):
    xb, yb = xb.to(device), yb.to(device)
    loss = loss_fn(model(xb), yb) / accum_steps
    loss.backward()
    if (i + 1) % accum_steps == 0:
        optimizer.step()
        optimizer.zero_grad()`,
  },
  {
    id: "early-stopping", title: "early stopping", cat: "train", size: "full",
    code: `best, patience, bad = float("inf"), 5, 0
for epoch in range(100):
    train_epoch(model, train_loader, optimizer, loss_fn)
    val_loss = evaluate(model, val_loader, loss_fn)
    if val_loss < best - 1e-4:
        best, bad = val_loss, 0
        torch.save(model.state_dict(), "best.pt")
    else:
        bad += 1
        if bad >= patience:
            print(f"early stop at epoch {epoch}")
            break`,
  },
  {
    id: "mixup", title: "mixup", cat: "train", size: "full",
    code: `def mixup(x, y, alpha=0.2):
    lam = np.random.beta(alpha, alpha)
    perm = torch.randperm(x.size(0), device=x.device)
    x_mix = lam * x + (1 - lam) * x[perm]
    return x_mix, y, y[perm], lam`,
  },
  {
    id: "average-meter", title: "AverageMeter", cat: "train", size: "full",
    code: `class AverageMeter:
    def __init__(self):
        self.sum = 0.0
        self.count = 0

    def update(self, val, n=1):
        self.sum += val * n
        self.count += n

    @property
    def avg(self):
        return self.sum / max(self.count, 1)`,
  },
  {
    id: "kfold-skeleton", title: "k-fold OOF skeleton", cat: "train", size: "full",
    code: `oof = np.zeros(len(X))
for fold, (tr_idx, va_idx) in enumerate(kf.split(X, y)):
    model = MLP(X.shape[1]).to(device)
    optimizer = torch.optim.AdamW(model.parameters(), lr=1e-3)
    train_ds = TabularDataset(X[tr_idx], y[tr_idx])
    val_ds = TabularDataset(X[va_idx], y[va_idx])
    fit(model, train_ds, val_ds, optimizer)
    oof[va_idx] = predict(model, val_ds)
    print(f"fold {fold}: {score(y[va_idx], oof[va_idx]):.4f}")
print(f"overall cv: {score(y, oof):.4f}")`,
  },

  /* ---------------- eval ---------------- */

  {
    id: "evaluate-fn", title: "evaluate fn", cat: "eval", size: "full",
    code: `@torch.no_grad()
def evaluate(model, loader, loss_fn):
    model.eval()
    total = 0.0
    for xb, yb in loader:
        xb, yb = xb.to(device), yb.to(device)
        total += loss_fn(model(xb), yb).item() * len(xb)
    return total / len(loader.dataset)`,
  },
  {
    id: "predict-fn", title: "predict fn", cat: "eval", size: "full",
    code: `@torch.no_grad()
def predict(model, loader):
    model.eval()
    preds = []
    for xb in loader:
        xb = xb.to(device)
        out = model(xb).sigmoid()
        preds.append(out.cpu().numpy())
    return np.concatenate(preds)`,
  },
  {
    id: "no-grad-block", title: "eval mode + no_grad", cat: "eval", size: "drill",
    code: `model.eval()
with torch.no_grad():
    out = model(xb)`,
  },
  {
    id: "accuracy", title: "batch accuracy", cat: "eval", size: "drill",
    code: `preds = logits.argmax(dim=1)
acc = (preds == yb).float().mean().item()`,
  },
  {
    id: "softmax-topk", title: "softmax + topk", cat: "eval", size: "drill",
    code: `probs = logits.softmax(dim=-1)
top_p, top_i = probs.topk(5, dim=-1)`,
  },
  {
    id: "detach-cpu", title: "logits to numpy", cat: "eval", size: "drill",
    code: `out = model(xb)
loss = loss_fn(out, yb)
preds = out.detach().cpu().numpy()`,
  },
  {
    id: "tta-flip", title: "flip TTA", cat: "eval", size: "full",
    code: `@torch.no_grad()
def predict_tta(model, xb):
    model.eval()
    p1 = model(xb).softmax(dim=1)
    p2 = model(torch.flip(xb, dims=[-1])).softmax(dim=1)
    return (p1 + p2) / 2`,
  },

  /* ---------------- optim ---------------- */

  {
    id: "adamw-cosine", title: "AdamW + cosine", cat: "optim", size: "drill",
    code: `optimizer = torch.optim.AdamW(model.parameters(), lr=3e-4, weight_decay=1e-2)
scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=n_epochs)`,
  },
  {
    id: "onecycle", title: "OneCycleLR", cat: "optim", size: "full",
    code: `scheduler = torch.optim.lr_scheduler.OneCycleLR(
    optimizer,
    max_lr=1e-3,
    steps_per_epoch=len(train_loader),
    epochs=n_epochs,
)`,
  },
  {
    id: "warmup-cosine", title: "warmup + cosine lambda", cat: "optim", size: "full",
    code: `def lr_lambda(step):
    if step < warmup_steps:
        return step / max(warmup_steps, 1)
    progress = (step - warmup_steps) / max(total_steps - warmup_steps, 1)
    return 0.5 * (1 + math.cos(math.pi * progress))

scheduler = torch.optim.lr_scheduler.LambdaLR(optimizer, lr_lambda)`,
  },
  {
    id: "param-groups", title: "no-decay param groups", cat: "optim", size: "full",
    code: `decay, no_decay = [], []
for name, p in model.named_parameters():
    if not p.requires_grad:
        continue
    if p.ndim == 1 or name.endswith(".bias"):
        no_decay.append(p)
    else:
        decay.append(p)
optimizer = torch.optim.AdamW(
    [
        {"params": decay, "weight_decay": 1e-2},
        {"params": no_decay, "weight_decay": 0.0},
    ],
    lr=3e-4,
)`,
  },
  {
    id: "grad-clip", title: "gradient clipping", cat: "optim", size: "drill",
    code: `loss.backward()
torch.nn.utils.clip_grad_norm_(model.parameters(), max_norm=1.0)
optimizer.step()`,
  },
  {
    id: "current-lr", title: "read current lr", cat: "optim", size: "drill",
    code: `lr = optimizer.param_groups[0]["lr"]
print(f"epoch {epoch}: lr {lr:.2e}")`,
  },
  {
    id: "weighted-ce", title: "weighted CE + smoothing", cat: "optim", size: "drill",
    code: `weights = torch.tensor(class_weights, dtype=torch.float32, device=device)
loss_fn = nn.CrossEntropyLoss(weight=weights, label_smoothing=0.1)`,
  },

  /* ---------------- amp ---------------- */

  {
    id: "amp-loop", title: "AMP train loop", cat: "amp", size: "full",
    code: `scaler = torch.amp.GradScaler("cuda")
for xb, yb in loader:
    xb, yb = xb.to(device), yb.to(device)
    optimizer.zero_grad()
    with torch.amp.autocast("cuda"):
        loss = loss_fn(model(xb), yb)
    scaler.scale(loss).backward()
    scaler.step(optimizer)
    scaler.update()`,
  },
  {
    id: "amp-clip", title: "AMP + grad clip", cat: "amp", size: "full",
    code: `scaler.scale(loss).backward()
scaler.unscale_(optimizer)
torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
scaler.step(optimizer)
scaler.update()
optimizer.zero_grad()`,
  },

  /* ---------------- ckpt ---------------- */

  {
    id: "save-ckpt", title: "save checkpoint", cat: "ckpt", size: "full",
    code: `torch.save(
    {
        "model": model.state_dict(),
        "optimizer": optimizer.state_dict(),
        "epoch": epoch,
        "best_score": best,
    },
    f"ckpt_epoch{epoch}.pt",
)`,
  },
  {
    id: "load-ckpt", title: "resume checkpoint", cat: "ckpt", size: "full",
    code: `ckpt = torch.load("ckpt.pt", map_location=device)
model.load_state_dict(ckpt["model"])
optimizer.load_state_dict(ckpt["optimizer"])
start_epoch = ckpt["epoch"] + 1`,
  },
  {
    id: "state-dict", title: "save/load state_dict", cat: "ckpt", size: "drill",
    code: `torch.save(model.state_dict(), "model.pt")
model.load_state_dict(torch.load("model.pt", map_location="cpu"))`,
  },
  {
    id: "ema", title: "EMA shadow weights", cat: "ckpt", size: "full",
    code: `class EMA:
    def __init__(self, model, decay=0.999):
        self.decay = decay
        self.shadow = {k: v.clone() for k, v in model.state_dict().items()}

    @torch.no_grad()
    def update(self, model):
        for k, v in model.state_dict().items():
            if v.dtype.is_floating_point:
                self.shadow[k].mul_(self.decay).add_(v, alpha=1 - self.decay)`,
  },

  /* ---------------- league ---------------- */

  {
    id: "league-imports", title: "league core imports", cat: "league", size: "drill",
    code: `import numpy as np
import pandas as pd
from itertools import combinations, permutations, product
from collections import Counter, defaultdict, deque
from heapq import heappush, heappop`,
  },
  {
    id: "league-read-safe", title: "safe csv + validated merge", cat: "league", size: "drill",
    code: `df = pd.read_csv("data.csv", dtype={"id": str}, keep_default_na=False)
lookup = pd.read_csv("lookup.csv", dtype={"key": str}, keep_default_na=False)
df = df.merge(lookup, on="key", how="left", validate="many_to_one")
assert df["val"].notna().all()`,
  },
  {
    id: "league-submit-gate", title: "submission gate", cat: "league", size: "drill",
    code: `out = sample.copy()
assert len(out) == len(sample)
assert out["datapointID"].is_unique
assert set(out["datapointID"]) == set(answers)
out["answer"] = out["datapointID"].map(answers)
assert out["answer"].notna().all()
out.to_csv("submission.csv", index=False)`,
  },
  {
    id: "league-group-tiebreak", title: "groupby + tie-break", cat: "league", size: "drill",
    code: `totals = df.groupby(["group", "item"], as_index=False)["val"].sum()
totals = totals.sort_values(
    ["group", "val", "item"],
    ascending=[True, False, True],
)
top = totals.drop_duplicates("group", keep="first")`,
  },
  {
    id: "league-broadcast-mask", title: "keepdims + multi-axis mask", cat: "league", size: "drill",
    code: `row_mean = X.mean(axis=1, keepdims=True)
above_cnt = (X > row_mean).sum(axis=1)
hot_days = (temps > limit).any(axis=2).sum(axis=1)`,
  },
  {
    id: "league-pairwise-dist", title: "pairwise distances", cat: "league", size: "drill",
    code: `diff = P[:, None, :] - T[None, :, :]
man_idx = np.abs(diff).sum(axis=2).argmin(axis=1)
euc_idx = (diff ** 2).sum(axis=2).argmin(axis=1)`,
  },
  {
    id: "league-prefix-diff", title: "safe diff + prefix sums", cat: "league", size: "drill",
    code: `changes = np.diff(x.astype(float))
p = np.r_[0, x.cumsum()]
win_sums = p[k:] - p[:-k]`,
  },
  {
    id: "league-affine-solve", title: "affine lstsq + rint", cat: "league", size: "drill",
    code: `X_aug = np.column_stack([X, np.ones(len(X))])
W = np.linalg.lstsq(X_aug, Y, rcond=None)[0]
A, b = W[:-1].T, W[-1]
X_int = np.rint(np.linalg.solve(A, (Y_test - b).T).T).astype(int)`,
  },
  {
    id: "league-exp-gain", title: "expected gain + cost matrix", cat: "league", size: "drill",
    code: `gains = value * (p_after - p_before)
best_action = int((costs @ probs).argmin())`,
  },
  {
    id: "league-bayes", title: "Bayes posterior", cat: "league", size: "drill",
    code: `joint = prior * likelihood
posterior = joint / joint.sum()`,
  },
  {
    id: "league-contest-skeleton", title: "contest CSV skeleton", cat: "league", size: "full",
    code: `raw = pd.read_csv("data.csv", dtype={"id_col": str}, keep_default_na=False)
sample = pd.read_csv("sample_submission.csv", dtype=str, keep_default_na=False)

answers = {}
for key, grp in raw.groupby("group_col"):
    answers[key] = solve_group(grp)

out = sample.copy()
assert len(out) == len(sample)
assert out["datapointID"].is_unique
assert set(out["datapointID"]) == set(answers)
out["answer"] = out["datapointID"].map(answers)
assert out["answer"].notna().all()
out.to_csv("submission.csv", index=False)`,
  },
  {
    id: "league-subset-search", title: "exact subset search", cat: "league", size: "full",
    code: `best_score = -1.0
best_pick = []
for flags in product([0, 1], repeat=len(items)):
    chosen = [x for x, f in zip(items, flags) if f]
    cost = sum(x[0] for x in chosen)
    if cost <= budget:
        score = sum(x[1] for x in chosen)
        if score > best_score:
            best_score = score
            best_pick = chosen`,
  },
  {
    id: "league-knapsack-dp", title: "0/1 budget knapsack DP", cat: "league", size: "full",
    code: `def knapsack(items, budget):
    dp = [0] * (budget + 1)
    for cost, val in items:
        for b in range(budget, cost - 1, -1):
            dp[b] = max(dp[b], dp[b - cost] + val)
    return dp[budget]`,
  },
  {
    id: "league-binary-search", title: "monotone binary search", cat: "league", size: "full",
    code: `def first_true(lo, hi, ok):
    assert not ok(lo) and ok(hi)
    while hi - lo > 1:
        mid = (lo + hi) // 2
        if ok(mid):
            hi = mid
        else:
            lo = mid
    return hi`,
  },
  {
    id: "league-bfs-grid", title: "grid BFS shortest path", cat: "league", size: "full",
    code: `def grid_bfs(grid, start):
    rows, cols = len(grid), len(grid[0])
    dist = {start: 0}
    q = deque([start])
    while q:
        r, c = q.popleft()
        for dr, dc in [(1, 0), (-1, 0), (0, 1), (0, -1)]:
            nr, nc = r + dr, c + dc
            if 0 <= nr < rows and 0 <= nc < cols and grid[nr][nc] != "#":
                if (nr, nc) not in dist:
                    dist[(nr, nc)] = dist[(r, c)] + 1
                    q.append((nr, nc))
    return dist`,
  },
  {
    id: "league-dijkstra", title: "Dijkstra shortest path", cat: "league", size: "full",
    code: `def dijkstra(graph, start):
    dist = {start: 0}
    heap = [(0, start)]
    while heap:
        d, u = heappop(heap)
        if d != dist[u]:
            continue
        for v, w in graph.get(u, []):
            nd = d + w
            if nd < dist.get(v, float("inf")):
                dist[v] = nd
                heappush(heap, (nd, v))
    return dist`,
  },
  {
    id: "league-hypothesis-elim", title: "batch hypothesis elimination", cat: "league", size: "full",
    code: `def find_hypothesis(hypotheses, observations, compatible):
    valid = []
    for h in hypotheses:
        if all(compatible(obs, h) for obs in observations):
            valid.append(h)
    assert len(valid) == 1
    return valid[0]`,
  },
  {
    id: "league-prefix-hash", title: "prefix-sum hash count", cat: "league", size: "full",
    code: `def count_subarrays(nums, target):
    seen = Counter({0: 1})
    prefix = 0
    total = 0
    for x in nums:
        prefix += x
        total += seen[prefix - target]
        seen[prefix] += 1
    return total`,
  },
  {
    id: "league-affine-verify", title: "affine fit + residual check", cat: "league", size: "full",
    code: `X_aug = np.column_stack([X_cal, np.ones(len(X_cal))])
W, _, rank, _ = np.linalg.lstsq(X_aug, Y_cal, rcond=None)
assert rank == X_aug.shape[1]
assert np.max(np.abs(X_aug @ W - Y_cal)) < 1e-6
A, b = W[:-1].T, W[-1]
X_rec = np.linalg.solve(A, (Y_test - b).T).T
X_int = np.rint(X_rec).astype(int)
assert np.max(np.abs(X_rec - X_int)) < 1e-6`,
  },
  {
    id: "league-bruteforce-oracle", title: "brute-force oracle test", cat: "league", size: "full",
    code: `rng = np.random.default_rng(42)
for trial in range(50):
    n = int(rng.integers(1, 10))
    arr = rng.integers(-5, 6, size=n)
    got = fast_fn(arr)
    exp = slow_fn(arr)
    assert np.array_equal(got, exp)
print("all random oracle tests passed")`,
  },
];
