"""BiRefNet masks (official ONNX weights from github.com/ZhengPeng7/BiRefNet/releases, no remote code). Usage: birefnet.py <model> <out_dir> in.png ..."""
import sys, time, os, cv2, numpy as np, onnxruntime as ort
from pathlib import Path
R = Path(__file__).resolve().parent.parent
MODELS = {"hr": "BiRefNet_HR-general-epoch_130", "hrmat": "BiRefNet_HR-matting-epoch_135", "gen": "BiRefNet-general-epoch_244"}
def session(k):
    o = ort.SessionOptions(); o.intra_op_num_threads = 6; o.enable_mem_pattern = False; o.enable_cpu_mem_arena = False
    return ort.InferenceSession(str(R / f".cache/models/{MODELS[k]}.onnx"), o, providers=["CPUExecutionProvider"])
def predict(s, rgb):
    i = s.get_inputs()[0]; n = i.shape[2] if isinstance(i.shape[2], int) else 2048; h, w = rgb.shape[:2]
    x = cv2.resize(rgb, (n, n), interpolation=cv2.INTER_AREA if max(h, w) > n else cv2.INTER_CUBIC).astype(np.float32) / 255
    x = ((x - [.485, .456, .406]) / [.229, .224, .225]).astype(np.float32).transpose(2, 0, 1)[None]
    if "16" in i.type: x = x.astype(np.float16)
    y = s.run(None, {i.name: x})[-1][0, 0].astype(np.float32); y = 1 / (1 + np.exp(-y)) if y.min() < -.01 or y.max() > 1.01 else y
    return np.clip(cv2.resize(y, (w, h), interpolation=cv2.INTER_AREA if max(h, w) < n else cv2.INTER_CUBIC), 0, 1)
if __name__ == "__main__":
    k, out, *fs = sys.argv[1:]; os.makedirs(out, exist_ok=True); fs = [f for f in fs if not os.path.exists(f"{out}/{Path(f).name}")]
    if fs:
        t = time.time(); s = session(k); print(k, s.get_inputs()[0].shape, s.get_inputs()[0].type, f"load {time.time() - t:.0f}s", flush=True)
        for f in fs:
            t = time.time(); m = predict(s, cv2.cvtColor(cv2.imread(f), cv2.COLOR_BGR2RGB)); cv2.imwrite(f"{out}/{Path(f).name}", (m * 65535).round().astype(np.uint16)); print(Path(f).name, f"{time.time() - t:.0f}s", flush=True)
