package expo.modules.transitmodule

import android.content.Context
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.File
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL
import java.util.zip.ZipFile

private const val FEED_URL = "https://www.transperth.wa.gov.au/TimetablePDFs/GoogleTransit/Production/google_transit.zip"
private const val DIR = "transit"
private const val FEED_FILE = "google_transit.zip"
private const val STOPS_FILE = "stops.json"
private const val RAIL_FILE = "rail-stops.json"
private const val META_FILE = "meta.json"
/** Extracts written before this carry no way-out paths; they're rebuilt. */
private const val EXTRACT_VERSION = 6
/** Route timetables written by an older version are rebuilt. */
private const val ROUTE_VERSION = 1
/** How far on along a route the way-out path reaches (seconds after the bus leaves), and at most this many stops. */
private const val AWAY_SECONDS = 12 * 60
private const val AWAY_MAX_STOPS = 3
/** How far back along a route the approach path reaches (seconds before the bus arrives). */
private const val APPROACH_SECONDS = 45 * 60
/** The most routes a stop's approach paths cover. */
private const val APPROACH_MAX_ROUTES = 14

/**
 * Transperth's official timetable (GTFS), for bus times. The feed is one big
 * zip (every stop time on the network), so it's downloaded only when it has
 * changed, and read once per sync: a stop index for search, and a small
 * departures extract for each stop the Commute card follows. The card then
 * works from those extracts, offline.
 */
class TransitModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private val dir: File
    get() = File(context.filesDir, DIR).apply { mkdirs() }

  /** One sync at a time: a second call waits and then finds the work done. */
  private val lock = Any()

  override fun definition() = ModuleDefinition {
    Name("TransitModule")

    AsyncFunction("getStatus") {
      status()
    }

    AsyncFunction("sync") { stopIds: List<String>, force: Boolean ->
      synchronized(lock) {
        val zip = File(dir, FEED_FILE)
        val meta = readMeta()
        val changed = download(zip, if (force || !zip.exists()) "" else meta.optString("feedModified"))
        val wanted = stopIds.toSet()
        val have = extractsOnDisk()
        val stopsIndex = File(dir, STOPS_FILE)
        if (changed || !stopsIndex.exists() || !File(dir, RAIL_FILE).exists()) buildStopIndex(zip, stopsIndex)
        val toBuild = if (changed) wanted else wanted - have
        if (toBuild.isNotEmpty()) buildExtracts(zip, toBuild)
        // Stops no longer followed.
        (have - wanted).forEach { stopFile(it).delete() }
        // A new feed: the route timetables built from the old one are stale.
        if (changed) dir.listFiles { f -> f.name.startsWith("route-") }?.forEach { it.delete() }
        meta.put("syncedAt", System.currentTimeMillis())
        writeMeta(meta)
      }
      status()
    }

    AsyncFunction("clear") {
      synchronized(lock) {
        dir.listFiles()?.forEach { it.delete() }
      }
      status()
    }

    // The timetable's train platforms for stations ("Claremont Stn" → its platforms), by name.
    AsyncFunction("findRailStops") { names: List<String> ->
      findRailStops(names)
    }

    AsyncFunction("searchStops") { query: String, limit: Int ->
      searchStops(query, limit)
    }

    // Every trip of a bus route, by its number on the sign ("950"), for the route finder: built from the timetable on the first ask
    // for a route (a pass over the feed - a few seconds), kept until the feed changes. Null: no timetable yet, or no such route.
    AsyncFunction("getRouteTimetable") { code: String ->
      synchronized(lock) {
        val zip = File(dir, FEED_FILE)
        val key = code.trim().uppercase().replace(Regex("[^A-Z0-9]"), "")
        if (!zip.exists() || key.isEmpty()) {
          null
        } else {
          val file = File(dir, "route-$key.json")
          val cached = try {
            file.exists() && JSONObject(file.readText()).optInt("v", 0) >= ROUTE_VERSION
          } catch (e: Exception) {
            false
          }
          if (!cached) buildRoute(zip, code.trim(), file)
          if (file.exists()) file.readText() else null
        }
      }
    }

    AsyncFunction("getStopTimetable") { stopId: String ->
      val file = stopFile(stopId)
      if (file.exists()) file.readText() else null
    }
  }

  // ------------------------------------------------------------------ status / meta

  private fun status(): Map<String, Any?> {
    val meta = readMeta()
    return mapOf(
      "hasData" to File(dir, STOPS_FILE).exists(),
      "syncedAt" to meta.optLong("syncedAt", 0L).toDouble(),
      "feedModified" to meta.optString("feedModified", ""),
      "stops" to extractsOnDisk().toList(),
      "bytes" to (dir.listFiles()?.sumOf { it.length() } ?: 0L).toDouble(),
    )
  }

  private fun readMeta(): JSONObject = try {
    JSONObject(File(dir, META_FILE).readText())
  } catch (e: Exception) {
    JSONObject()
  }

  private fun writeMeta(meta: JSONObject) {
    File(dir, META_FILE).writeText(meta.toString())
  }

  private fun stopFile(stopId: String) = File(dir, "stop-${stopId.replace(Regex("[^A-Za-z0-9_-]"), "_")}.json")

  private fun extractsOnDisk(): Set<String> =
    dir.listFiles()?.mapNotNull { file ->
      val name = file.name
      if (name.startsWith("stop-") && name.endsWith(".json")) {
        try {
          val json = JSONObject(file.readText())
          if (json.optInt("v", 1) < EXTRACT_VERSION) null else json.optString("id").takeIf { it.isNotEmpty() }
        } catch (e: Exception) {
          null
        }
      } else {
        null
      }
    }?.toSet() ?: emptySet()

  // ------------------------------------------------------------------ download

  /**
   * Fetches the feed unless it's unchanged since `lastModified` (sent as
   * If-Modified-Since). Returns whether a new feed was saved. Written to a temp
   * file first, so a dropped connection never leaves half a zip behind.
   */
  private fun download(zip: File, lastModified: String): Boolean {
    val connection = (URL(FEED_URL).openConnection() as HttpURLConnection).apply {
      connectTimeout = 20_000
      readTimeout = 60_000
      instanceFollowRedirects = true
      if (lastModified.isNotEmpty()) setRequestProperty("If-Modified-Since", lastModified)
    }
    try {
      val code = connection.responseCode
      if (code == HttpURLConnection.HTTP_NOT_MODIFIED) return false
      if (code != HttpURLConnection.HTTP_OK) throw Exception("Transperth timetable: HTTP $code")
      val temp = File(dir, "$FEED_FILE.part")
      connection.inputStream.use { input -> temp.outputStream().use { input.copyTo(it, 64 * 1024) } }
      if (!temp.renameTo(zip)) {
        temp.copyTo(zip, overwrite = true)
        temp.delete()
      }
      val meta = readMeta()
      meta.put("feedModified", connection.getHeaderField("Last-Modified") ?: "")
      writeMeta(meta)
      return true
    } finally {
      connection.disconnect()
    }
  }

  // ------------------------------------------------------------------ reading the feed

  /** Streams one of the feed's CSV files: `onRow(columns, row)` per data row. */
  private fun readCsv(zip: ZipFile, name: String, onRow: (Map<String, Int>, List<String>) -> Unit) {
    val entry = zip.getEntry(name)
      ?: zip.entries().asSequence().firstOrNull { it.name.endsWith("/$name") }
      ?: return
    BufferedReader(InputStreamReader(zip.getInputStream(entry), Charsets.UTF_8), 256 * 1024).use { reader ->
      val header = reader.readLine()?.removePrefix("﻿") ?: return
      val columns = parseCsvLine(header).mapIndexed { i, key -> key.trim() to i }.toMap()
      while (true) {
        val line = reader.readLine() ?: break
        if (line.isEmpty()) continue
        onRow(columns, parseCsvLine(line))
      }
    }
  }

  /** One CSV line, with "quoted, fields" and "" escapes. */
  private fun parseCsvLine(line: String): List<String> {
    if (line.indexOf('"') < 0) return line.split(',')
    val out = ArrayList<String>()
    val field = StringBuilder()
    var quoted = false
    var i = 0
    while (i < line.length) {
      val c = line[i]
      when {
        quoted && c == '"' && i + 1 < line.length && line[i + 1] == '"' -> {
          field.append('"')
          i++
        }
        c == '"' -> quoted = !quoted
        c == ',' && !quoted -> {
          out.add(field.toString())
          field.setLength(0)
        }
        else -> field.append(c)
      }
      i++
    }
    out.add(field.toString())
    return out
  }

  private fun List<String>.col(columns: Map<String, Int>, key: String): String =
    columns[key]?.let { getOrNull(it) }?.trim() ?: ""

  /** Every boardable bus / ferry stop, for search: [id, code, name, lat, lon]. */
  private fun buildStopIndex(zipFile: File, out: File) {
    val stops = JSONArray()
    val rail = JSONArray()
    ZipFile(zipFile).use { zip ->
      readCsv(zip, "stops.txt") { c, row ->
        val type = row.col(c, "location_type")
        if (type.isNotEmpty() && type != "0") return@readCsv
        // Train platforms aren't searchable stops (trains come live); they're kept apart, to find a station's first train.
        if (row.col(c, "supported_modes") == "Rail") {
          rail.put(JSONArray().put(row.col(c, "stop_id")).put(row.col(c, "stop_name")))
          return@readCsv
        }
        stops.put(
          JSONArray()
            .put(row.col(c, "stop_id"))
            .put(row.col(c, "stop_code"))
            .put(row.col(c, "stop_name"))
            .put(row.col(c, "stop_lat").toDoubleOrNull() ?: 0.0)
            .put(row.col(c, "stop_lon").toDoubleOrNull() ?: 0.0),
        )
      }
    }
    out.writeText(stops.toString())
    File(dir, RAIL_FILE).writeText(rail.toString())
  }

  private fun findRailStops(names: List<String>): List<String> {
    val file = File(dir, RAIL_FILE)
    if (!file.exists()) return emptyList()
    val wanted = names.map { it.trim().lowercase() }.filter { it.isNotEmpty() }
    val rail = JSONArray(file.readText())
    val found = ArrayList<String>()
    for (i in 0 until rail.length()) {
      val entry = rail.getJSONArray(i)
      val name = entry.optString(1).trim().lowercase()
      if (wanted.any { name == it || name.startsWith("$it platform") }) found.add(entry.optString(0))
    }
    return found
  }

  private fun searchStops(query: String, limit: Int): List<Map<String, Any>> {
    val file = File(dir, STOPS_FILE)
    if (!file.exists()) return emptyList()
    val words = query.trim().lowercase().split(Regex("\\s+")).filter { it.isNotEmpty() }
    if (words.isEmpty()) return emptyList()
    val stops = JSONArray(file.readText())
    val found = ArrayList<Pair<Int, Map<String, Any>>>()
    for (i in 0 until stops.length()) {
      val s = stops.getJSONArray(i)
      val code = s.optString(1)
      val name = s.optString(2)
      val haystack = "$code ${name.lowercase()}"
      if (!words.all { haystack.contains(it) }) continue
      // A stop number typed exactly comes first, then names starting with the query.
      val rank = when {
        code == query.trim() -> 0
        name.lowercase().startsWith(words.first()) -> 1
        else -> 2
      }
      found.add(rank to mapOf("id" to s.optString(0), "code" to code, "name" to name, "lat" to s.optDouble(3), "lon" to s.optDouble(4)))
    }
    return found.sortedWith(compareBy({ it.first }, { it.second["name"] as String })).take(limit).map { it.second }
  }

  /**
   * One pass over stop_times for the stops asked for, then the trips, routes
   * and calendars those rows need. A trip's last stop is dropped (nothing
   * departs there - it's where the bus ends), as are rail trips.
   */
  private fun buildExtracts(zipFile: File, stopIds: Set<String>) {
    data class Row(val stop: String, val trip: String, val seconds: Int, val sequence: Int)

    val rows = ArrayList<Row>()
    ZipFile(zipFile).use { zip ->
      // Stop times are grouped by trip; a trip's final row is its terminus.
      var currentTrip = ""
      var lastKeptIndex = -1
      var lastRowKept = false
      readCsv(zip, "stop_times.txt") { c, row ->
        val trip = row.col(c, "trip_id")
        if (trip != currentTrip) {
          if (lastRowKept && lastKeptIndex >= 0) rows.removeAt(lastKeptIndex)
          currentTrip = trip
          lastKeptIndex = -1
        }
        lastRowKept = false
        val stop = row.col(c, "stop_id")
        if (stop !in stopIds) return@readCsv
        if (row.col(c, "pickup_type") == "1") return@readCsv
        val seconds = parseTime(row.col(c, "departure_time").ifEmpty { row.col(c, "arrival_time") }) ?: return@readCsv
        rows.add(Row(stop, trip, seconds, row.col(c, "stop_sequence").toIntOrNull() ?: 0))
        lastKeptIndex = rows.size - 1
        lastRowKept = true
      }
      if (lastRowKept && lastKeptIndex >= 0) rows.removeAt(lastKeptIndex)

      val tripIds = rows.mapTo(HashSet()) { it.trip }
      val trips = HashMap<String, Triple<String, String, String>>() // trip → (route, service, headsign)
      readCsv(zip, "trips.txt") { c, row ->
        val id = row.col(c, "trip_id")
        if (id in tripIds) trips[id] = Triple(row.col(c, "route_id"), row.col(c, "service_id"), row.col(c, "trip_headsign"))
      }
      val routeIds = trips.values.mapTo(HashSet()) { it.first }
      val routes = HashMap<String, String>() // route → short name; rail left out
      readCsv(zip, "routes.txt") { c, row ->
        val id = row.col(c, "route_id")
        if (id !in routeIds) return@readCsv
        routes[id] = row.col(c, "route_short_name").ifEmpty { row.col(c, "route_long_name") }
      }
      val serviceIds = trips.values.mapTo(HashSet()) { it.second }
      val services = HashMap<String, JSONObject>()
      readCsv(zip, "calendar.txt") { c, row ->
        val id = row.col(c, "service_id")
        if (id !in serviceIds) return@readCsv
        val days = listOf("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")
          .joinToString("") { row.col(c, it).ifEmpty { "0" } }
        services[id] = JSONObject()
          .put("days", days)
          .put("start", row.col(c, "start_date"))
          .put("end", row.col(c, "end_date"))
          .put("add", JSONArray())
          .put("remove", JSONArray())
      }
      readCsv(zip, "calendar_dates.txt") { c, row ->
        val id = row.col(c, "service_id")
        if (id !in serviceIds) return@readCsv
        // A service only in calendar_dates runs on its listed dates alone.
        val service = services.getOrPut(id) {
          JSONObject().put("days", "0000000").put("start", "").put("end", "").put("add", JSONArray()).put("remove", JSONArray())
        }
        val key = if (row.col(c, "exception_type") == "1") "add" else "remove"
        service.getJSONArray(key).put(row.col(c, "date"))
      }
      // One representative trip per stop and route + headsign: its earlier stops are where a bus on
      // that route is on its way in, for the map. The one furthest along its route wins, so a stop
      // that only some trips start at still shows the way in.
      val best = HashMap<Pair<String, String>, Int>()
      val chosen = HashMap<String, LinkedHashMap<String, Pair<String, String>>>() // stop → "route|headsign" → (route, trip)
      for (row in rows) {
        val (routeId, _, headsign) = trips[row.trip] ?: continue
        val route = routes[routeId] ?: continue
        val byRoute = chosen.getOrPut(row.stop) { LinkedHashMap() }
        val key = "$route|$headsign"
        if (row.sequence > (best[row.stop to key] ?: -1)) {
          best[row.stop to key] = row.sequence
          byRoute[key] = route to row.trip
        }
      }
      val wantedTrips = chosen.values.flatMapTo(HashSet()) { byRoute -> byRoute.values.map { it.second } }
      val tripStops = HashMap<String, ArrayList<Triple<String, Int, Int>>>() // trip → its stops in order, with (departure, arrival) times
      if (wantedTrips.isNotEmpty()) {
        readCsv(zip, "stop_times.txt") { c, row ->
          val trip = row.col(c, "trip_id")
          if (trip !in wantedTrips) return@readCsv
          val seconds = parseTime(row.col(c, "departure_time").ifEmpty { row.col(c, "arrival_time") }) ?: return@readCsv
          tripStops.getOrPut(trip) { ArrayList() }.add(Triple(row.col(c, "stop_id"), seconds, parseTime(row.col(c, "arrival_time")) ?: seconds))
        }
      }
      val needPlaces = HashSet<String>(stopIds)
      tripStops.values.forEach { list -> list.forEach { needPlaces.add(it.first) } }

      val stopInfo = HashMap<String, Pair<String, String>>() // id → (code, name)
      val places = HashMap<String, Pair<Double, Double>>() // id → (lat, lon)
      val placeNames = HashMap<String, String>() // id → name
      readCsv(zip, "stops.txt") { c, row ->
        val id = row.col(c, "stop_id")
        if (id in stopIds) stopInfo[id] = row.col(c, "stop_code") to row.col(c, "stop_name")
        if (id in needPlaces) {
          val lat = row.col(c, "stop_lat").toDoubleOrNull()
          val lon = row.col(c, "stop_lon").toDoubleOrNull()
          if (lat != null && lon != null) {
            places[id] = lat to lon
            placeNames[id] = row.col(c, "stop_name")
          }
        }
      }

      for (stopId in stopIds) {
        val serviceIndex = HashMap<String, Int>()
        val serviceList = JSONArray()
        val routeNames = sortedSetOf<String>(compareBy<String>({ it.toIntOrNull() ?: Int.MAX_VALUE }, { it }))
        val departures = rows.asSequence()
          .filter { it.stop == stopId }
          .mapNotNull { row ->
            val (routeId, serviceId, headsign) = trips[row.trip] ?: return@mapNotNull null
            val route = routes[routeId] ?: return@mapNotNull null
            val service = services[serviceId] ?: return@mapNotNull null
            val index = serviceIndex.getOrPut(serviceId) {
              serviceList.put(service)
              serviceList.length() - 1
            }
            routeNames.add(route)
            Triple(row.seconds, route, headsign) to index
          }
          .sortedBy { it.first.first }
          .fold(JSONArray()) { out, (dep, index) ->
            out.put(JSONArray().put(dep.first).put(dep.second).put(dep.third).put(index))
          }
        val (code, name) = stopInfo[stopId] ?: ("" to stopId)
        val approach = JSONArray()
        for ((route, tripId) in (chosen[stopId]?.values ?: emptyList<Pair<String, String>>()).take(APPROACH_MAX_ROUTES)) {
          val list = tripStops[tripId] ?: continue
          val at = list.indexOfFirst { it.first == stopId }
          if (at < 0) continue
          val points = JSONArray()
          for (i in 0..at) {
            val before = if (i == at) 0 else maxOf(0, list[at].third - list[i].second) // to this stop's arrival
            val place = places[list[i].first] ?: continue
            if (before > APPROACH_SECONDS) continue
            points.put(JSONArray().put(place.first).put(place.second).put(before).put(placeNames[list[i].first] ?: ""))
          }
          // A stop a route starts at has no way in: one point, the stop itself (the bus waits there).
          if (points.length() < 1) continue
          // Where it goes next: the stops after this one, for buses that have just left (seconds after it leaves).
          val away = JSONArray()
          for (i in at + 1 until list.size) {
            if (away.length() >= AWAY_MAX_STOPS) break
            val after = maxOf(0, list[i].third - list[at].second)
            if (after > AWAY_SECONDS) break
            val place = places[list[i].first] ?: continue
            away.put(JSONArray().put(place.first).put(place.second).put(after).put(placeNames[list[i].first] ?: ""))
          }
          val headsign = trips[tripId]?.third ?: ""
          // A layover at a hub (train or university station): the bus sits here from arriving until departing.
          val dwell = maxOf(0, list[at].second - list[at].third)
          approach.put(JSONObject().put("route", route).put("headsign", headsign).put("dwell", dwell).put("points", points).put("away", away))
        }
        val here = places[stopId]
        val extract = JSONObject()
          .put("v", EXTRACT_VERSION)
          .put("id", stopId)
          .put("lat", here?.first ?: 0.0)
          .put("lon", here?.second ?: 0.0)
          .put("approach", approach)
          .put("code", code)
          .put("name", name)
          .put("routes", JSONArray(routeNames.toList()))
          .put("departures", departures)
          .put("services", serviceList)
        stopFile(stopId).writeText(extract.toString())
      }
    }
  }

  /**
   * One bus route's whole timetable, by its short name: the stops it serves and each trip's times along them (arrival and
   * departure, seconds after the service day's midnight), with the calendars that say which days a trip runs. One pass over
   * stop_times for just this route's trips. Nothing is written when there's no such route (rail has no short name).
   */
  private fun buildRoute(zipFile: File, code: String, out: File) {
    out.delete()
    ZipFile(zipFile).use { zip ->
      val wanted = code.lowercase()
      val routeIds = HashSet<String>()
      val names = LinkedHashSet<String>()
      readCsv(zip, "routes.txt") { c, row ->
        val short = row.col(c, "route_short_name")
        if (short.isNotEmpty() && short.lowercase() == wanted) {
          routeIds.add(row.col(c, "route_id"))
          row.col(c, "route_long_name").takeIf { it.isNotEmpty() }?.let { names.add(it) }
        }
      }
      if (routeIds.isEmpty()) return

      data class Trip(val service: String, val headsign: String, val direction: Int)
      val trips = HashMap<String, Trip>()
      readCsv(zip, "trips.txt") { c, row ->
        if (row.col(c, "route_id") in routeIds) {
          trips[row.col(c, "trip_id")] = Trip(row.col(c, "service_id"), row.col(c, "trip_headsign"), row.col(c, "direction_id").toIntOrNull() ?: 0)
        }
      }
      if (trips.isEmpty()) return

      // Stop times come grouped by trip, in order: (stop, arrival, departure).
      val times = HashMap<String, ArrayList<Triple<String, Int, Int>>>()
      readCsv(zip, "stop_times.txt") { c, row ->
        val trip = row.col(c, "trip_id")
        if (trip !in trips) return@readCsv
        val departure = parseTime(row.col(c, "departure_time").ifEmpty { row.col(c, "arrival_time") }) ?: return@readCsv
        val arrival = parseTime(row.col(c, "arrival_time")) ?: departure
        times.getOrPut(trip) { ArrayList() }.add(Triple(row.col(c, "stop_id"), arrival, departure))
      }

      val stopIds = LinkedHashSet<String>()
      times.values.forEach { list -> list.forEach { stopIds.add(it.first) } }
      val info = HashMap<String, List<Any>>() // id → [code, name, lat, lon]
      readCsv(zip, "stops.txt") { c, row ->
        val id = row.col(c, "stop_id")
        if (id !in stopIds) return@readCsv
        val lat = row.col(c, "stop_lat").toDoubleOrNull() ?: return@readCsv
        val lon = row.col(c, "stop_lon").toDoubleOrNull() ?: return@readCsv
        info[id] = listOf(row.col(c, "stop_code"), row.col(c, "stop_name"), lat, lon)
      }
      val stopIndex = HashMap<String, Int>()
      val stopList = JSONArray()
      for (id in stopIds) {
        val place = info[id] ?: continue
        stopIndex[id] = stopList.length()
        stopList.put(JSONArray().put(id).put(place[0]).put(place[1]).put(place[2]).put(place[3]))
      }

      val serviceIds = trips.values.mapTo(HashSet()) { it.service }
      val services = HashMap<String, JSONObject>()
      readCsv(zip, "calendar.txt") { c, row ->
        val id = row.col(c, "service_id")
        if (id !in serviceIds) return@readCsv
        val days = listOf("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")
          .joinToString("") { row.col(c, it).ifEmpty { "0" } }
        services[id] = JSONObject().put("days", days).put("start", row.col(c, "start_date")).put("end", row.col(c, "end_date")).put("add", JSONArray()).put("remove", JSONArray())
      }
      readCsv(zip, "calendar_dates.txt") { c, row ->
        val id = row.col(c, "service_id")
        if (id !in serviceIds) return@readCsv
        val service = services.getOrPut(id) {
          JSONObject().put("days", "0000000").put("start", "").put("end", "").put("add", JSONArray()).put("remove", JSONArray())
        }
        service.getJSONArray(if (row.col(c, "exception_type") == "1") "add" else "remove").put(row.col(c, "date"))
      }
      val serviceIndex = HashMap<String, Int>()
      val serviceList = JSONArray()
      for (id in serviceIds) {
        serviceIndex[id] = serviceList.length()
        serviceList.put(services[id] ?: JSONObject().put("days", "0000000").put("start", "").put("end", "").put("add", JSONArray()).put("remove", JSONArray()))
      }

      val tripList = ArrayList<Pair<Int, JSONObject>>()
      for ((id, trip) in trips) {
        val list = times[id] ?: continue
        val stops = JSONArray()
        for ((stop, arrival, departure) in list) {
          val index = stopIndex[stop] ?: continue
          stops.put(JSONArray().put(index).put(arrival).put(departure))
        }
        if (stops.length() < 2) continue
        val first = stops.getJSONArray(0).getInt(2)
        tripList.add(first to JSONObject().put("s", serviceIndex[trip.service] ?: 0).put("h", trip.headsign).put("d", trip.direction).put("t", stops))
      }
      val tripsOut = JSONArray()
      tripList.sortedBy { it.first }.forEach { tripsOut.put(it.second) }

      val json = JSONObject()
        .put("v", ROUTE_VERSION)
        .put("code", code)
        .put("names", JSONArray(names.toList()))
        .put("stops", stopList)
        .put("services", serviceList)
        .put("trips", tripsOut)
      out.writeText(json.toString())
    }
  }

  /** "HH:MM:SS" (hours may pass 24) → seconds after the service day's midnight. */
  private fun parseTime(value: String): Int? {
    val parts = value.split(':')
    if (parts.size < 2) return null
    val h = parts[0].trim().toIntOrNull() ?: return null
    val m = parts[1].toIntOrNull() ?: return null
    val s = parts.getOrNull(2)?.toIntOrNull() ?: 0
    return h * 3600 + m * 60 + s
  }
}
