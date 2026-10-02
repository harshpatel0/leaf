package expo.modules.assistantmodule

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray
import org.json.JSONObject

/**
 * Leaf Assistant's engine (see [Understander]): takes a typed question and the names the app knows, and
 * answers with one intent from a fixed list plus the names it found. It has no network access (this module's
 * manifest asks for no permission), keeps nothing, and produces no text of its own.
 */
class AssistantModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("AssistantModule")

    Function("understand") { question: String, entitiesJson: String ->
      val entities = ArrayList<Entity>()
      val array = JSONArray(entitiesJson)
      for (i in 0 until array.length()) {
        val item = array.getJSONObject(i)
        val names = item.getJSONArray("names")
        entities.add(Entity(item.getString("kind"), item.getString("id"), List(names.length()) { names.getString(it) }))
      }
      val understood = Understander.understand(question, entities)
      val matches = JSONArray()
      for (m in understood.matches) {
        matches.put(JSONObject().put("kind", m.kind).put("id", m.id).put("name", m.name).put("score", m.score))
      }
      JSONObject().put("intent", understood.intent).put("confidence", understood.confidence).put("matches", matches).toString()
    }
  }
}
