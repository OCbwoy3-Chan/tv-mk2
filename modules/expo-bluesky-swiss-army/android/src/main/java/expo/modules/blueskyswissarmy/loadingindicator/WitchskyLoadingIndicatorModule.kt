package expo.modules.blueskyswissarmy.loadingindicator

import android.content.Context
import android.graphics.Color
import android.graphics.drawable.DrawableWrapper
import android.view.ContextThemeWrapper
import android.widget.ImageView
import androidx.swiperefreshlayout.widget.CircularProgressDrawable
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout
import com.google.android.material.R
import com.google.android.material.loadingindicator.LoadingIndicator
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.types.ColorCompat
import expo.modules.kotlin.views.ExpoView

class WitchskyLoadingIndicatorModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("WitchskyLoadingIndicator")

    AsyncFunction("setRefreshIndicator") { layout: SwipeRefreshLayout, color: Color, animate: Boolean ->
      // Keep AndroidX in charge of the pull distance, gesture, and return animation.
      for (index in 0 until layout.childCount) {
        val circle = layout.getChildAt(index) as? ImageView ?: continue
        val indicator = when (val current = circle.drawable) {
          is RefreshDrawable -> current
          is CircularProgressDrawable -> RefreshDrawable(createIndicator(layout.context)).also {
            circle.setImageDrawable(it)
          }
          else -> continue
        }
        indicator.update(ColorCompat.toArgb(color), layout.progressCircleDiameter, animate)
        break
      }
    }.runOnQueue(Queues.MAIN)

    View(LoadingIndicatorView::class) {
      Prop("color") { view: LoadingIndicatorView, color: Color ->
        view.setColor(ColorCompat.toArgb(color))
      }

      Prop("animating", true) { view: LoadingIndicatorView, animating: Boolean ->
        view.setAnimating(animating)
      }
    }
  }
}

/** A cancelled pull can leave the circle visible but scaled to zero. */
private class RefreshDrawable(private val indicator: LoadingIndicator) : DrawableWrapper(indicator.drawable) {
  private var animate = false

  fun update(color: Int, diameter: Int, animate: Boolean) {
    indicator.setIndicatorColor(color)
    indicator.indicatorSize = diameter * 3 / 5
    this.animate = animate
    indicator.drawable.setVisible(isVisible, false, animate)
    invalidateSelf()
  }

  override fun setVisible(visible: Boolean, restart: Boolean): Boolean {
    val changed = super.setVisible(visible, restart)
    if (visible && !animate) indicator.drawable.setVisible(true, false, false)
    return changed
  }
}

// Keep Material's theme scoped to this widget; the app uses AppCompat.
private fun createIndicator(context: Context) =
  LoadingIndicator(ContextThemeWrapper(context, R.style.Theme_Material3Expressive_DayNight))

class LoadingIndicatorView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  override val shouldUseAndroidLayout = true

  private val indicator = createIndicator(context)

  init {
    addView(indicator, LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT)
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    // The Material widget otherwise draws its default 38dp shape even in smaller bounds.
    indicator.indicatorSize = minOf(w, h)
  }

  fun setColor(color: Int) {
    indicator.setIndicatorColor(color)
    indicator.drawable.staticDummyDrawable?.setTint(color)
  }

  fun setAnimating(animating: Boolean) {
    // Hiding the widget stops its animator. Use the same icon as Android's reduced motion mode.
    indicator.visibility = if (animating) VISIBLE else INVISIBLE
    foreground = if (animating) null else indicator.drawable.staticDummyDrawable
  }
}
