/*
 * Stations along each Transperth train line, in route order (index 0 is the
 * end nearer the city). Ported from aiotransperth's generated line table:
 * https://github.com/Chris112/aiotransperth
 *
 * MIT License — Copyright (c) 2026 Chris
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

export const LINE_STATIONS: Record<string, readonly string[]> = {
  "Airport Line": [
    "High Wycombe Stn",
    "Airport Central Stn",
    "Redcliffe Stn",
    "Bayswater Stn",
    "Meltham Stn",
    "Claremont Stn",
    "Mt Lawley Stn",
    "East Perth Stn",
    "Claisebrook Stn",
    "McIver Stn",
    "Perth Stn",
    "City West Stn",
    "West Leederville Stn",
    "Subiaco Stn",
    "Daglish Stn",
    "Shenton Park Stn",
    "Karrakatta Stn",
    "Loch Street Stn",
    "Claremont Stn",
  ],
  "Armadale Line": [
    "Perth Stn",
    "McIver Stn",
    "Claisebrook Stn",
    "Perth Stadium Stn",
    "Burswood Stn",
    "Victoria Park Stn",
    "Carlisle Stn",
    "Oats Street Stn",
    "Queens Park Stn",
    "Cannington Stn",
    "Beckenham Stn",
    "Kenwick Stn",
    "Maddington Stn",
    "Gosnells Stn",
    "Seaforth Stn",
    "Kelmscott Stn",
    "Challis Stn",
    "Sherwood Stn",
    "Armadale Stn",
    "Byford Stn",
  ],
  "Ellenbrook Line": [
    "Perth Stn",
    "McIver Stn",
    "Claisebrook Stn",
    "East Perth Stn",
    "Mt Lawley Stn",
    "Claremont Stn",
    "Meltham Stn",
    "Bayswater Stn",
    "Morley Stn",
    "Noranda Stn",
    "Ballajura Stn",
    "Whiteman Park Stn",
    "Ellenbrook Stn",
  ],
  "Fremantle Line": [
    "Perth Stn",
    "City West Stn",
    "West Leederville Stn",
    "Subiaco Stn",
    "Daglish Stn",
    "Shenton Park Stn",
    "Karrakatta Stn",
    "Loch Street Stn",
    "Claremont Stn",
    "Swanbourne Stn",
    "Grant Street Stn",
    "Cottesloe Stn",
    "Mosman Park Stn",
    "Victoria Street Stn",
    "North Fremantle Stn",
    "Fremantle Stn",
  ],
  "Mandurah Line": [
    "Perth Underground Stn",
    "Elizabeth Quay Stn",
    "Canning Bridge Stn",
    "Bull Creek Stn",
    "Murdoch Stn",
    "Cockburn Central Stn",
    "Aubin Grove Stn",
    "Kwinana Stn",
    "Wellard Stn",
    "Rockingham Stn",
    "Warnbro Stn",
    "Lakelands Stn",
    "Mandurah Stn",
  ],
  "Midland Line": [
    "Perth Stn",
    "McIver Stn",
    "Claisebrook Stn",
    "East Perth Stn",
    "Mt Lawley Stn",
    "Claremont Stn",
    "Meltham Stn",
    "Bayswater Stn",
    "Ashfield Stn",
    "Bassendean Stn",
    "Success Hill Stn",
    "Guildford Stn",
    "East Guildford Stn",
    "Woodbridge Stn",
    "Midland Stn",
  ],
  "Thornlie-Cockburn Line": [
    "Perth Stn",
    "McIver Stn",
    "Claisebrook Stn",
    "Perth Stadium Stn",
    "Burswood Stn",
    "Victoria Park Stn",
    "Carlisle Stn",
    "Oats Street Stn",
    "Queens Park Stn",
    "Cannington Stn",
    "Beckenham Stn",
    "Thornlie Stn",
    "Nicholson Road Stn",
    "Ranford Road Stn",
    "Cockburn Central Stn",
  ],
  "Yanchep Line": [
    "Elizabeth Quay Stn",
    "Perth Underground Stn",
    "Leederville Stn",
    "Glendalough Stn",
    "Stirling Stn",
    "Warwick Stn",
    "Greenwood Stn",
    "Whitfords Stn",
    "Edgewater Stn",
    "Joondalup Stn",
    "Currambine Stn",
    "Clarkson Stn",
    "Butler Stn",
    "Alkimos Stn",
    "Eglinton Stn",
    "Yanchep Stn",
  ],
};
