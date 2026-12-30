// Apple Vision foreground mask (macOS 14+). Usage: vision in.png out.png [in out ...]  -> 8-bit grey alpha at full image size
import Vision; import CoreImage; import Foundation
let ctx = CIContext(); let a = CommandLine.arguments; var i = 1
while i + 1 < a.count {
  let u = URL(fileURLWithPath: a[i]), out = URL(fileURLWithPath: a[i + 1]); i += 2
  do {
    let h = VNImageRequestHandler(url: u), r = VNGenerateForegroundInstanceMaskRequest(); try h.perform([r])
    guard let o = r.results?.first else { print("none", u.lastPathComponent); continue }
    let b = try o.generateScaledMaskForImage(forInstances: o.allInstances, from: h)
    try ctx.writePNGRepresentation(of: CIImage(cvPixelBuffer: b), to: out, format: .L8, colorSpace: CGColorSpace(name: CGColorSpace.linearGray)!); print("ok", u.lastPathComponent, o.allInstances.count)
  } catch { print("err", u.lastPathComponent, error.localizedDescription) }
}
