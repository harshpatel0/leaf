package expo.modules.deskmodule

/**
 * Being allowed files in Leaf's settings isn't enough by itself: you also say yes on the phone, each time LeafDesk is
 * turned on. A computer left unlocked somewhere can't go through your photos while the phone is in your pocket. Unless
 * you've said always, which is remembered with the computer (`always`).
 */
class DeskGate(private val always: (String) -> Boolean, private val onChange: () -> Unit) {
  enum class State(val text: String) { NONE("none"), ASKING("asking"), YES("yes"), ALWAYS("always"), NO("no") }

  private val states = HashMap<String, State>()

  @Synchronized
  fun of(computer: String): State = if (always(computer)) State.ALWAYS else states[computer] ?: State.NONE

  /** Whether you've said yes already. */
  fun isOpen(computer: String): Boolean = of(computer).let { it == State.YES || it == State.ALWAYS }

  /** Lets a computer through, or asks you and refuses it for now. Once you've said no, it can't ask again. */
  fun check(computer: String) {
    val (state, new) = synchronized(this) {
      val before = of(computer)
      if (before == State.NONE) states[computer] = State.ASKING
      of(computer) to (before == State.NONE)
    }
    if (new) onChange()
    when (state) {
      State.YES, State.ALWAYS -> return
      State.NO -> throw DeskRefusal("You said no to this on your phone. You can change that in Leaf’s settings, under LeafDesk")
      else -> throw DeskRefusal("Allow this on your phone. It’s in Leaf’s settings, under LeafDesk")
    }
  }

  @Synchronized
  fun answer(computer: String, yes: Boolean) {
    states[computer] = if (yes) State.YES else State.NO
  }

  @Synchronized
  fun forget(computer: String) {
    states.remove(computer)
  }

  @Synchronized
  fun clear() = states.clear()
}
