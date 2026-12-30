import SwiftUI

/**
 The rice bowl, whose rice is what is left of the budget and whose face is how
 the day is going. Drawn rather than an image, because the rice goes down.
 */
struct WidgetBowl: View {
  let bowl: WidgetSnapshot.Bowl
  let face: Bool
  let paint: Paint
  let accented: Bool

  var body: some View {
    GeometryReader { geometry in
      let w = geometry.size.width
      let h = geometry.size.height
      let rim = h * 0.42
      let shine = accented ? 0.0 : 1.0
      ZStack(alignment: .topLeading) {
        rice(w: w, rim: rim)
        Capsule().fill(paint.bowl)
          .overlay(Capsule().fill(.black.opacity(0.24 * shine)))
          .frame(width: w * 0.36, height: h * 0.09)
          .offset(x: w * 0.32, y: h * 0.91)
        BowlShape().fill(paint.bowl)
          .overlay(
            // The light side, which is what makes it a bowl and not a semicircle.
            BowlShape().fill(.white.opacity(0.16 * shine))
              .mask(alignment: .leading) { Rectangle().frame(width: w * 0.2) }
          )
          .frame(width: w * 0.94, height: h * 0.54)
          .offset(x: w * 0.03, y: rim)
        Capsule().fill(paint.bowl)
          .overlay(alignment: .top) {
            Capsule().fill(.white.opacity(0.28 * shine))
              .frame(width: w * 0.9, height: h * 0.03)
              .padding(.top, h * 0.02)
          }
          .frame(width: w, height: h * 0.12)
          .offset(y: rim - h * 0.05)
        if face {
          BowlFace(mood: bowl.mood, ink: Palette.hex("1B3A2B"))
            .frame(width: w * 0.42, height: h * 0.26)
            .offset(x: w * 0.29, y: rim + h * 0.15)
            // On a tinted home screen every colour comes out white, the ink too, so
            // the face is cut out of the bowl rather than drawn on it.
            .blendMode(accented ? .destinationOut : .normal)
        }
      }
      .compositingGroup()
    }
  }

  /// Grains heaped over the rim. Lower as the day is eaten, and gone past the budget.
  @ViewBuilder
  private func rice(w: CGFloat, rim: CGFloat) -> some View {
    let fill = min(max(bowl.fill, 0), 1)
    if fill > 0.01 {
      let height = rim * (0.22 + 0.7 * fill)
      RiceShape()
        .fill(accented ? .white.opacity(0.6) : Palette.hex("FFFDF6"))
        .overlay(RiceShape().stroke(Color.black.opacity(0.1), lineWidth: 1.5))
        .frame(width: w * 0.8, height: height * 2)
        .offset(x: w * 0.1, y: rim - height)
    }
  }
}

private struct BowlShape: Shape {
  func path(in rect: CGRect) -> Path {
    var path = Path()
    path.move(to: .zero)
    path.addLine(to: CGPoint(x: rect.width, y: 0))
    path.addCurve(
      to: CGPoint(x: rect.width * 0.66, y: rect.height),
      control1: CGPoint(x: rect.width * 0.98, y: rect.height * 0.62),
      control2: CGPoint(x: rect.width * 0.84, y: rect.height))
    path.addLine(to: CGPoint(x: rect.width * 0.34, y: rect.height))
    path.addCurve(
      to: .zero,
      control1: CGPoint(x: rect.width * 0.16, y: rect.height),
      control2: CGPoint(x: rect.width * 0.02, y: rect.height * 0.62))
    path.closeSubpath()
    return path
  }
}

/// The top half of an ellipse with a bumpy edge. Its foot stands behind the rim.
private struct RiceShape: Shape {
  func path(in rect: CGRect) -> Path {
    let bumps = 9
    let centre = CGPoint(x: rect.midX, y: rect.midY)
    func point(_ index: Int) -> CGPoint {
      let angle = Double.pi * (1 - Double(index) / Double(bumps))
      return CGPoint(
        x: centre.x + cos(angle) * rect.width / 2, y: centre.y - sin(angle) * rect.height / 2)
    }
    var path = Path()
    path.move(to: point(0))
    for index in 1...bumps {
      let start = point(index - 1)
      let end = point(index)
      let middle = CGPoint(x: (start.x + end.x) / 2, y: (start.y + end.y) / 2)
      // Pushed out from the centre, so every bump faces away from the heap.
      path.addQuadCurve(
        to: end,
        control: CGPoint(
          x: middle.x + (middle.x - centre.x) * 0.16, y: middle.y + (middle.y - centre.y) * 0.26))
    }
    path.closeSubpath()
    return path
  }
}

/// Two eyes and a mouth. `mood` is the app's word for the day.
private struct BowlFace: View {
  let mood: String
  let ink: Color

  var body: some View {
    GeometryReader { geometry in
      let w = geometry.size.width
      let h = geometry.size.height
      let line = StrokeStyle(lineWidth: max(2, w * 0.055), lineCap: .round, lineJoin: .round)
      ForEach([0.14, 0.86], id: \.self) { x in
        let centre = CGPoint(x: w * x, y: h * 0.3)
        if mood == "happy" {
          Circle().fill(ink).frame(width: w * 0.14, height: w * 0.14).position(centre)
        } else {
          eye(at: centre, size: w * 0.14).stroke(ink, style: line)
        }
        Ellipse().fill(Palette.hex("FF4D6D").opacity(mood == "sleepy" ? 0.2 : 0.38))
          .frame(width: w * 0.17, height: w * 0.1)
          .position(x: w * (x < 0.5 ? 0.02 : 0.98), y: h * 0.7)
      }
      mouth(w: w, h: h).stroke(ink, style: line)
    }
  }

  /// Shut and drooping, squeezed up over a full stomach, or crossed out.
  private func eye(at centre: CGPoint, size: CGFloat) -> Path {
    Path { path in
      switch mood {
      case "sleepy":
        path.move(to: CGPoint(x: centre.x - size * 0.6, y: centre.y))
        path.addQuadCurve(
          to: CGPoint(x: centre.x + size * 0.6, y: centre.y),
          control: CGPoint(x: centre.x, y: centre.y + size * 0.8))
      case "full":
        path.move(to: CGPoint(x: centre.x - size * 0.6, y: centre.y + size * 0.3))
        path.addQuadCurve(
          to: CGPoint(x: centre.x + size * 0.6, y: centre.y + size * 0.3),
          control: CGPoint(x: centre.x, y: centre.y - size * 0.7))
      default:
        let r = size * 0.45
        path.move(to: CGPoint(x: centre.x - r, y: centre.y - r))
        path.addLine(to: CGPoint(x: centre.x + r, y: centre.y + r))
        path.move(to: CGPoint(x: centre.x + r, y: centre.y - r))
        path.addLine(to: CGPoint(x: centre.x - r, y: centre.y + r))
      }
    }
  }

  private func mouth(w: CGFloat, h: CGFloat) -> Path {
    Path { path in
      switch mood {
      case "sleepy":
        path.addEllipse(in: CGRect(x: w * 0.45, y: h * 0.66, width: w * 0.1, height: w * 0.1))
      case "over":
        path.move(to: CGPoint(x: w * 0.36, y: h * 0.8))
        path.addQuadCurve(
          to: CGPoint(x: w * 0.5, y: h * 0.8), control: CGPoint(x: w * 0.43, y: h * 0.58))
        path.addQuadCurve(
          to: CGPoint(x: w * 0.64, y: h * 0.8), control: CGPoint(x: w * 0.57, y: h * 1.02))
      default:
        path.move(to: CGPoint(x: w * 0.34, y: h * 0.62))
        path.addQuadCurve(
          to: CGPoint(x: w * 0.66, y: h * 0.62),
          control: CGPoint(x: w * 0.5, y: h * (mood == "full" ? 1.25 : 1.05)))
      }
    }
  }
}
