package expo.modules.frostmodule

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Frosted surfaces over Leaf's background, from one blurred copy of it (see FrostView). */
class FrostModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("FrostModule")

    View(FrostView::class) {
      Prop("source") { view: FrostView, source: String? ->
        view.setSource(source)
      }
      Prop("sharp") { view: FrostView, sharp: Boolean? ->
        view.setSharp(sharp ?: false)
      }
    }
  }
}
