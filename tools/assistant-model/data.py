"""
Training phrases for Leaf Assistant's embedding model.

Every class is a list of templates; `{slot}` is filled from the SLOTS tables below. Templates (not finished phrases) are what
gets held out when measuring, so the score says how well it copes with a phrasing it has never seen.

To teach it something new: add templates to the class (or a new class here AND a handler in src/assistant/answer.ts), then run
`train.py`. Classes the JS knows are listed in CLASSES at the bottom; the order is the order in the file.
"""
import random
import re

SLOTS = {
    'place': ['perth', 'fremantle', 'sydney', 'melbourne', 'brisbane', 'nairobi', 'london', 'tokyo', 'new york', 'kenya', 'paris', 'bali', 'singapore', 'dubai', 'adelaide', 'hobart', 'darwin', 'canberra', 'auckland', 'joondalup', 'mandurah', 'cottesloe', 'perth airport', 'the airport', 'curtin', 'scarborough', 'rockingham', 'kalgoorlie', 'broome', 'los angeles', 'berlin', 'cape town', 'mumbai', 'toronto', 'seoul'],
    'station': ['leederville', 'cottesloe', 'perth', 'fremantle', 'claremont', 'joondalup', 'armadale', 'midland', 'mandurah', 'cannington', 'bayswater', 'stirling', 'butler', 'ellenbrook', 'yanchep', 'subiaco', 'victoria park', 'cockburn', 'thornlie', 'booragoon', 'canning bridge'],
    'vehicle': ['train', 'bus', 'trains', 'buses', 'train', 'train', 'bus'],
    'item': ['milk', 'bread', 'eggs', 'bananas', 'butter', 'rice', 'toilet paper', 'coffee', 'chicken', 'apples', 'cheese', 'pasta', 'call mum', 'pay rent', 'book the dentist', 'email the landlord', 'wash the car', 'take out the bins', 'finish the assignment', 'buy a birthday present', 'water the plants', 'renew my rego', 'order a pizza', 'pick up the parcel', 'fix the bike', 'text jess', 'feed the cat', 'iron shirts'],
    'list': ['shopping', 'groceries', 'to do', 'work', 'holiday', 'weekend', 'bunnings', 'packing', 'uni', 'chores', 'wishlist', 'party', 'camping', 'home'],
    'time': ['5pm', 'tomorrow at 9', 'in 20 minutes', 'tonight', 'on friday at 3pm', '7:30am', 'in an hour', 'at noon', 'tomorrow morning', 'at 6', 'in 10 minutes', 'next monday at 8am', 'this evening', 'at 4:15 pm', 'in two hours', 'tomorrow at 5pm', 'saturday at 10'],
    'duration': ['5 minutes', 'ten minutes', '1 hour', '90 seconds', 'half an hour', '25 minutes', '3 minutes', '45 minutes', 'two minutes', '20 minutes', 'an hour', '15 minutes', '30 seconds', 'one minute', '12 minutes'],
    'show': ['severance', 'dune', 'arcane', 'the bear', 'breaking bad', 'succession', 'one piece', 'the last of us', 'oppenheimer', 'andor', 'shogun', 'frieren', 'fallout', 'house of the dragon'],
    'team': ['the dockers', 'the eagles', 'the lakers', 'man city', 'liverpool', 'arsenal', 'the warriors', 'collingwood', 'real madrid', 'the celtics', 'barcelona', 'the wallabies', 'the broncos'],
    'league': ['nba', 'afl', 'nfl', 'premier league', 'a league', 'la liga', 'nrl', 'mlb', 'champions league', 'f1', 'super rugby'],
    'stock': ['apple', 'tesla', 'bitcoin', 'nvidia', 'aapl', 'microsoft', 'amazon', 'google', 'the asx', 'ethereum', 'bhp', 'the nasdaq', 'meta', 'netflix', 'the s and p'],
    'card': ['weather', 'traffic', 'news', 'stocks', 'sports', 'notes', 'to do', 'calendar', 'countdown', 'screen time', 'timer', 'stopwatch', 'calculator', 'converter', 'flights', 'commute', 'world time', 'popcorn', 'youtube', 'wikipedia', 'gps', 'media', 'reminders', 'transtrack', 'music'],
    'setting': ['compact cards', 'the pinned strip', 'slim pinned cards', 'the flyout menu', 'live notifications', 'pinned widgets', 'progress bars', 'auto pin', 'compact mode', 'live updates', 'the cards menu', 'pinned cards on screen'],
    'topic': ['sourdough', 'guitar lessons', 'how to tie a tie', 'lofi beats', 'cat videos', 'react native', 'cooking pasta', 'yoga for beginners', 'the f1 highlights', 'minecraft', 'piano tutorials', 'home workouts', 'rick astley', 'perth sunsets'],
    'thing': ['photosynthesis', 'the internet', 'inflation', 'a black hole', 'serendipity', 'ada lovelace', 'the moon landing', 'mount everest', 'the french revolution', 'bitcoin', 'dna', 'the eiffel tower', 'quantum computing', 'napoleon', 'the speed of light', 'peru', 'machine learning'],
    'theme': ['light', 'dark', 'focus', 'sun'],
    'name': ['holiday', 'groceries', 'weekend jobs', 'gift ideas', 'work', 'packing', 'birthday', 'house stuff', 'uni', 'books to read'],
    'n': ['2', '3', '5', '7', '10'],
    'event': ['christmas', 'my birthday', 'the holidays', 'new year', 'the exam', 'the trip', 'easter', 'summer', 'the wedding', 'graduation'],
    'flight': ['qf72', 'ba15', 'vA 123', 'qf9', 'sq216', 'ek421', 'nz176', 'jq 21'],
}

# ---------------------------------------------------------------------------------------------------------------- templates
T = {}

T['next_departure'] = [
    'when is my next {vehicle}', 'when is the next {vehicle}', 'next {vehicle}', 'next {vehicle} from {station}', 'next {vehicle} to {station}',
    'when does the {station} {vehicle} leave', 'when is the {station} {vehicle}', '{station} {vehicle} times', 'when do i need to leave for the {vehicle}',
    'how long until my {vehicle}', 'how many minutes until the next {vehicle}', 'is my {vehicle} on time', 'is the {vehicle} running late', 'any {vehicle} soon',
    'what time is the next {vehicle} to {station}', 'when is the next {vehicle} leaving {station}', 'what time does the {vehicle} to {station} go', 'what is leaving from {station}',
    'what {vehicle} is coming', 'when does my {vehicle} arrive', 'when is the next one from {station}', 'how long till the {vehicle} from {station}', 'timetable for {station}',
    'are there any delays on the {vehicle}', 'is the {station} line running', 'what platform is the {vehicle} from {station}', 'do i have time to catch the {vehicle}',
    'when should i leave to catch the {vehicle} from {station}', 'what is the next departure from {station}', 'which {vehicle} is next', 'am i going to miss my {vehicle}',
    'when is the {vehicle} to {station} due', 'departures from {station}', 'how far away is the {vehicle}', 'show me {vehicle} times for {station}', 'next {station} {vehicle}',
    'when is the last {vehicle} from {station}', 'is there a {vehicle} to {station} now', 'how long do i have to wait for the {vehicle}',
]
T['open_card'] = [
    'open {card}', 'show me {card}', 'show {card}', 'go to {card}', 'take me to {card}', 'jump to {card}', 'pull up {card}', 'bring up {card}', 'open my {card}',
    'open the {card} card', 'switch to {card}', 'show me my {card}', 'launch {card}', 'go to my {card}', 'show the {card} card', 'open up {card}', 'take me to the {card} card',
    'i want to see {card}', 'let me see {card}', 'scroll to {card}', 'find my {card} card', 'where is my {card} card', 'bring me to {card}', 'navigate to {card}',
    'can i see the {card} card', 'display {card}', 'focus on {card}', 'jump me to my {card}',
]
T['ask_card'] = [
    'how is {card}', 'what is on {card}', 'what is happening with {card}', 'status of {card}', 'any update on {card}', 'check {card}', 'what about {card}',
    'what does {card} say', 'update on my {card}', 'what is the latest on {card}', 'how is my {card}', 'what is my {card} showing', 'what is in my {card}',
    'give me an update on {card}', 'tell me about my {card} card', 'what has {card} got', 'what is new on {card}', 'read my {card}', 'what is the {card} saying',
    'anything on {card}', 'check my {card} card', 'summary of {card}', 'what does my {card} card say', 'catch me up on {card}',
]
T['read_list'] = [
    'what is on my {list} list', 'what is in my {list} list', 'read my {list} list', 'read me my {list} list', 'what do i need to buy', 'what is left on my {list} list',
    'what is on my list', 'what is on my to do list', 'what do i need to do', 'what is left to do', 'what are my tasks', 'what tasks do i have', 'what do i have to do today',
    'my to do list', 'read my list', 'what is still on my list', 'how many tasks do i have', 'how many things are left', 'what is on the {list} list', 'list my tasks',
    'what is outstanding', 'what have i got to do', 'show me my {list} list', 'what else is on the {list} list', 'is there anything left on my {list} list', 'what is on my plate',
    'what do i still need to get', 'read out my {list} list', 'what do i need for {list}', 'whats on the shopping list', 'what is on my list today', 'what chores are left',
]
T['weather'] = [
    'what is the weather', 'how is the weather', 'weather today', 'weather in {place}', 'what is the weather in {place}', 'will it rain', 'is it going to rain', 'is it raining',
    'do i need an umbrella', 'how hot is it', 'how cold is it', 'what is the temperature', 'is it sunny', 'what is the forecast', 'will it rain tomorrow', 'will it rain in {place}',
    'what is the temperature in {place}', 'is it hot outside', 'is it cold out', 'do i need a jacket', 'should i bring a coat', 'how is the weather in {place} tomorrow', 'is it windy',
    'what is it like outside', 'will it be sunny this weekend', 'forecast for {place}', 'whats the weather going to be like', 'is it going to storm', 'how humid is it', 'is it a good day for the beach',
    'what is the uv today', 'will i get wet', 'rain chance today', 'how warm will it get', 'what is the weather like in {place} right now', 'how many degrees is it',
]
T['traffic'] = [
    'how is the traffic', 'what is the traffic like', 'how long to drive to {place}', 'how long will it take to drive to {place}', 'how is my drive', 'is there traffic',
    'how long to get to {place}', 'drive time to {place}', 'how bad is the traffic', 'traffic to {place}', 'is the traffic bad', 'any traffic on the way to {place}',
    'how long is the drive to {place}', 'when should i leave for {place}', 'when should i leave to avoid traffic', 'what is the best time to leave for {place}', 'are there any road works',
    'is the freeway clear', 'any crashes on my route', 'how long will my commute take by car', 'what is the drive like today', 'should i leave now to get to {place}',
    'is the road to {place} busy', 'how heavy is the traffic', 'eta to {place}', 'how long until i get to {place}', 'is there congestion', 'drive to {place}',
]
T['time_now'] = [
    'what time is it', 'what is the time', 'time in {place}', 'what time is it in {place}', 'current time', 'what time is it now', 'tell me the time', 'what is the time in {place} right now',
    'what is the time there', 'time now in {place}', 'whats the time in {place}', 'got the time', 'is it morning in {place}', 'what time is it over in {place}', 'what time is it for my mate in {place}',
    'how late is it in {place}', 'what is {place} time', 'clock in {place}', 'current time in {place}', 'what is the time difference to {place}', 'is it night in {place}',
]
T['media'] = [
    'what is playing', 'what song is this', 'what is this song', 'what music is playing', 'now playing', 'who sings this', 'what am i listening to', 'what song is playing',
    'what is playing now', 'what is the current song', 'who is this artist', 'what is this track called', 'whats this tune', 'which album is this', 'name of this song',
    'who is singing', 'what band is this', 'what is on right now', 'what is that song', 'what track is this',
]
T['help'] = [
    'help', 'what can you do', 'what can i ask', 'what can i ask you', 'how do you work', 'what are you', 'who are you', 'what can you help with', 'what do you do',
    'how does this work', 'what can i say', 'show me what you can do', 'give me some examples', 'what commands do you know', 'i need help', 'how do i use you', 'what are your features',
    'what are you capable of', 'list your abilities',
]
T['greet'] = ['hi', 'hello', 'hey', 'hey leaf', 'hi leaf', 'hello leaf', 'good morning', 'good afternoon', 'good evening', 'yo', 'hiya', 'hi there', 'hello there', 'morning', 'evening', 'howdy', 'g day', 'hey there leaf', 'sup', 'whats up leaf', 'how are you', 'good night', 'hey assistant']
T['thanks'] = ['thanks', 'thank you', 'cheers', 'thanks leaf', 'ta', 'great thanks', 'nice one', 'thank you leaf', 'thanks a lot', 'many thanks', 'ta very much', 'legend', 'perfect thanks', 'awesome thanks', 'cheers mate', 'thanks heaps', 'appreciate it', 'that is great thanks', 'brilliant', 'lovely thanks', 'good job', 'well done']

T['task_done'] = [
    'tick off {item}', 'cross {item} off the {list} list', 'check off {item}', 'mark {item} as done', 'mark {item} done', 'i bought {item}', 'got the {item}', 'i have done {item}', 'done with {item}',
    'tick {item} off my list', 'complete {item}', 'i finished {item}', '{item} is done', 'i did {item}', 'cross off {item}', 'mark {item} as complete', 'that is done, {item}', 'i have got {item}',
    'check {item} off the {list} list', 'finished {item}', 'already did {item}', 'i have already got {item}', 'set {item} to done', 'tick {item}', 'ive picked up {item}',
]
T['task_undone'] = [
    'untick {item}', 'uncheck {item}', 'mark {item} as not done', 'put {item} back on the list', '{item} is not done', 'i have not done {item} yet', 'unmark {item}', 'undo {item}',
    'reopen {item}', 'i still need {item}', 'actually i still need to {item}', 'oops put {item} back', 'mark {item} as incomplete', 'bring back {item}', 'i forgot {item} after all', 'uncross {item} on the {list} list',
]
T['task_remove'] = [
    'remove {item} from my list', 'delete {item}', 'take {item} off the {list} list', 'get rid of {item}', 'remove the task {item}', 'delete {item} from the {list} list', 'drop {item} from my list',
    'scrap {item}', 'i do not need {item} anymore', 'forget about {item}', 'remove {item}', 'take {item} off my list', 'cancel the task {item}', 'delete the {item} task', 'clear {item} from the list',
    'i do not need to {item} any more',
]
T['task_add'] = [
    'add {item} to my {list} list', 'add {item} to the list', 'put {item} on my {list} list', 'i need {item}', 'we need {item}', 'remember to {item}', 'add a task {item}', 'add {item}',
    'put {item} on the list', 'new task {item}', 'i need to {item}', 'do not let me forget to {item}', 'buy {item}', 'we are out of {item}', 'i am out of {item}', 'note {item} on my {list} list',
    'stick {item} on the {list} list', 'create a task to {item}', 'write down {item} on my list', 'throw {item} on the shopping list', 'we ran out of {item}', 'get {item} next time i shop',
    'can you add {item} to my {list} list', 'i have to {item}', 'schedule a task {item}', 'also add {item}', 'tack {item} onto the list', 'please remember {item}',
]
T['task_clear'] = [
    'clear the done tasks', 'clear completed tasks', 'remove all done items', 'clear ticked items', 'delete the completed ones', 'clean up my list', 'clear finished tasks from the {list} list',
    'get rid of the ticked tasks', 'empty out the done tasks', 'remove everything i have ticked', 'tidy my list', 'clear all completed', 'wipe the done items',
]

# --- the card topics: a question about a card's subject, without naming the card
T['topic_news'] = [
    'what is in the news', 'any headlines', 'what is happening in the world', 'latest news', 'what is the news today', 'show me the headlines', 'what is going on in the world',
    'any breaking news', 'what is new in the news', 'what are the top stories', 'news update', 'read me the news', 'what is happening today in the world', 'anything big in the news',
    'give me the headlines', 'what happened overnight', 'catch me up on the news', 'top story today', 'whats trending in the news', 'any news about {place}', 'news from {place}',
]
T['topic_stocks'] = [
    'how is {stock} doing', 'how is the market', 'what is the {stock} price', 'is {stock} up', 'is {stock} down today', 'how are my stocks', 'how are my shares doing', 'what is {stock} trading at',
    'stock price of {stock}', 'what did {stock} close at', 'is the market up', 'how is {stock} going', 'check {stock} stock', 'show me {stock} shares', 'how much is {stock} worth', 'has {stock} gone up',
    'what is {stock} at', 'how are the markets', 'is it a good day for stocks', 'am i making money on shares', 'portfolio update',
]
T['topic_sports'] = [
    'did {team} win', 'who won the game last night', '{league} scores', 'what is the score', 'when is the next {team} game', '{team} score', 'who is playing tonight', 'any {league} games today',
    'how did {team} go', 'what were the {league} results', 'show me the fixtures', 'is {team} playing today', 'what is the {league} ladder', '{league} fixtures', 'did {team} lose',
    'what is the score of the {team} game', 'any footy on', 'who won the match', 'when do {team} play next', 'latest {league} results', 'live scores',
]
T['topic_calendar'] = [
    'what is on today', 'do i have any meetings', 'what is my schedule tomorrow', 'am i free at 3', 'any appointments this week', 'when is my next event', 'what is on my calendar',
    'what is on tomorrow', 'do i have anything on this weekend', 'what is my day like', 'whats on my agenda', 'am i busy today', 'when is my next meeting', 'what is happening this week',
    'do i have plans tonight', 'what do i have on friday', 'any events today', 'what is next in my diary', 'is there anything in my calendar tomorrow', 'when is my next appointment', 'what is my afternoon looking like',
]
T['topic_popcorn'] = [
    'what should i watch', 'any good movies', 'what am i watching', 'what is on my watchlist', 'what episode am i up to', 'what is next on {show}', 'what episode of {show} am i on',
    'what movies are on my list', 'what shows am i watching', 'recommend something to watch', 'what is left to watch', 'what is in my watchlist', 'have i seen {show}', 'any new series',
    'what should i binge next', 'which episode is next on {show}', 'what did i watch last', 'what are the best films right now', 'is {show} on my list', 'what tv am i following',
]
T['topic_countdown'] = [
    'how many days until {event}', 'days until {event}', 'how long until {event}', 'how long till {event}', 'when is {event}', 'how many sleeps until {event}', 'countdown to {event}',
    'how many days left until {event}', 'how far away is {event}', 'days till {event}', 'how soon is {event}', 'how many weeks until {event}', 'what is coming up', 'what are my countdowns', 'any big dates coming up',
]
T['topic_screentime'] = [
    'how much screen time today', 'what app do i use most', 'how long have i been on my phone', 'am i addicted to my phone', 'how much have i used my phone', 'what is my screen time',
    'which app have i spent the most time on', 'how many hours on my phone today', 'phone usage today', 'am i on my phone too much', 'my usage', 'screen time this week', 'how much time on instagram',
    'what is eating my time', 'how long was i on my phone yesterday',
]
T['topic_notes'] = [
    'what did i write in my notes', 'read my notes', 'show me my notes', 'what is in my notes', 'what did i note down', 'find my note', 'what notes do i have', 'read my latest note',
    'what was that note i wrote', 'open my notes', 'list my notes', 'what did i jot down', 'show my note about {item}', 'do i have a note about {item}',
]
T['topic_flight'] = [
    'where is {flight}', 'is {flight} on time', 'has {flight} landed', 'when does {flight} land', 'track {flight}', 'is my flight late', 'where is my plane', 'is my flight delayed',
    'when does my plane land', 'what time does my flight arrive', 'has my flight taken off', 'flight status for {flight}', 'is {flight} in the air', 'how is my flight', 'has the plane left',
]
T['topic_gps'] = [
    'where am i', 'what is my speed', 'how fast am i going', 'what is my altitude', 'which way am i facing', 'what is my location', 'what suburb am i in', 'what street am i on', 'how high am i',
    'what is my heading', 'show me where i am', 'am i moving', 'my current location', 'am i lost', 'which direction am i heading', 'what is my gps position',
]
T['topic_converter'] = [
    'convert {n} km to miles', '{n} usd in aud', 'how many cups in a litre', 'what is the exchange rate', '{n} pounds in kilos', 'how much is {n} dollars in euros', 'convert {n} celsius to fahrenheit',
    'how many feet in a metre', '{n} miles in kilometres', 'what is {n} ounces in grams', 'usd to aud', 'what is the aud to usd rate', 'how many litres in {n} gallons', 'convert currency', 'inches to cm',
]
T['topic_reminders'] = [
    'what reminders do i have', 'any reminders today', 'what is due', 'what do i need to remember', 'what is due today', 'when is my next reminder', 'show me my reminders', 'what am i supposed to remember',
    'do i have any reminders', 'what reminders are coming up', 'is anything overdue', 'what is overdue', 'read my reminders', 'any deadlines coming up', 'what is due tomorrow',
]

# --- things to do
T['reminder_add'] = [
    'remind me to {item} {time}', 'remind me {time} to {item}', 'set a reminder to {item} {time}', 'set a reminder for {time} to {item}', 'add a reminder to {item} {time}', 'can you remind me to {item} {time}',
    'i need a reminder to {item} {time}', 'make a reminder {time} {item}', 'ping me {time} to {item}', 'do not let me forget to {item} {time}', 'nudge me {time} about {item}', 'alert me {time} to {item}',
    'remind me about {item} {time}', 'new reminder {item} {time}', 'create a reminder {time}: {item}', 'wake me {time} to {item}', 'tell me to {item} {time}', 'set a reminder {item} {time}',
    'reminder {time} {item}', 'i have to {item} {time} remind me', 'give me a reminder {time} for {item}',
]
T['timer_set'] = [
    'set a timer for {duration}', 'start a {duration} timer', 'timer {duration}', 'time {duration} for me', 'count down {duration}', 'set a {duration} timer', 'give me a {duration} timer',
    'start a timer for {duration}', 'set the timer to {duration}', 'put a timer on for {duration}', 'i need a timer for {duration}', 'begin a {duration} countdown', 'ring me in {duration}', 'alarm in {duration}',
    'wake me in {duration}', 'let me know in {duration}', 'timer for {duration} please', 'start counting {duration}', 'run a {duration} timer', 'tell me when {duration} is up',
]
T['timer_op'] = [
    'pause the timer', 'stop the timer', 'cancel the timer', 'resume the timer', 'reset the timer', 'continue the timer', 'unpause the timer', 'end the timer', 'dismiss the timer', 'turn off the timer',
    'how long is left on the timer', 'how much time is left', 'how long left on my timer', 'is my timer still running', 'kill the timer', 'restart the timer', 'hold the timer', 'switch off the timer',
]
T['stopwatch_op'] = [
    'start the stopwatch', 'stop the stopwatch', 'reset the stopwatch', 'lap', 'take a lap', 'mark a lap', 'pause the stopwatch', 'clear the stopwatch', 'begin the stopwatch', 'start timing me',
    'record a lap', 'lap time', 'run the stopwatch', 'zero the stopwatch', 'stop timing',
]
T['note_add'] = [
    'take a note {item}', 'note down {item}', 'add a note {item}', 'write a note that {item}', 'jot down {item}', 'save a note {item}', 'make a note of {item}', 'new note {item}', 'note that {item}',
    'write this down {item}', 'remember this {item}', 'put in my notes {item}', 'create a note {item}', 'jot this in my notes {item}', 'start a new note about {item}',
]
T['theme_set'] = [
    'switch to the {theme} theme', 'use {theme} mode', 'turn on {theme} mode', 'make it {theme}', 'go {theme}', 'change the theme to {theme}', '{theme} theme', '{theme} mode please',
    'set the theme to {theme}', 'i want {theme} mode', 'change to the {theme} look', 'use the {theme} look', 'switch to {theme}', 'can you make the screen {theme}', 'swap to {theme} mode',
]
T['setting_set'] = [
    'turn on {setting}', 'turn off {setting}', 'enable {setting}', 'disable {setting}', 'show {setting}', 'hide {setting}', 'switch on {setting}', 'switch off {setting}', '{setting} on', '{setting} off',
    'make cards compact', 'make the cards smaller', 'stop showing {setting}', 'start using {setting}', 'i want {setting} off', 'i want {setting} on', 'can you turn {setting} off', 'please enable {setting}',
    'change root settings {setting}', 'toggle {setting}', 'set {setting} to off', 'set {setting} to on', 'get rid of {setting}', 'use {setting}', 'turn {setting} on',
]
T['cards_fold'] = [
    'collapse all cards', 'fold all the cards', 'close all cards', 'expand all cards', 'open all my cards', 'unfold the cards', 'collapse everything', 'expand everything', 'shrink all cards',
    'minimise all cards', 'make all cards small', 'open every card', 'close every card', 'fold up my cards', 'show all cards expanded',
]
T['card_pin'] = [
    'pin {card}', 'unpin {card}', 'pin the {card} card', 'pin {card} to tiles', 'unpin the {card} card', 'put {card} on tiles', 'take {card} off tiles', 'pin my {card}', 'keep {card} pinned',
    'stick {card} on the home screen', 'pin {card} to the top', 'remove the pin from {card}', 'unpin my {card} card', 'add {card} to my pinned',
]
T['go_page'] = [
    'go to root', 'go to tiles', 'go to the drawer', 'take me to the home screen', 'switch to tiles', 'jump to the app drawer', 'go to all apps', 'go home', 'show me my apps', 'go to the root page',
    'swipe to the drawer', 'back to tiles', 'show the app drawer', 'open the drawer', 'take me to root',
]
T['list_add'] = [
    'make a new list called {name}', 'create a list for {name}', 'start a {name} list', 'new list {name}', 'add a new to do list called {name}', 'make me a {name} list', 'create a new list named {name}',
    'i want a new list for {name}', 'set up a {name} list', 'new to do list {name}', 'add a list called {name}', 'open a new list {name}',
]
T['card_power'] = [
    'turn on {card}', 'turn off {card}', 'switch on the {card} card', 'switch off {card}', 'enable the {card} card', 'disable {card}', 'add a {card} card', 'add the {card} card to root', 'create a {card} card',
    'i want a {card} card', 'get rid of the {card} card', 'put {card} on root', 'wake up {card}', 'turn {card} back on', 'stop {card} updating', 'make me a {card} card', 'activate {card}', 'deactivate {card}',
]
T['media_control'] = [
    'pause the music', 'play the music', 'skip this song', 'next song', 'previous song', 'resume the music', 'pause', 'play', 'skip', 'go back a song', 'stop the music', 'next track', 'play the previous track',
    'unpause the music', 'skip this track', 'pause the song', 'play something', 'turn the music off', 'keep playing', 'go to the next song', 'restart this song', 'replay that song',
]
T['popcorn_op'] = [
    'i watched the next episode of {show}', 'next episode of {show}', 'mark {show} as watched', 'add {show} to my watchlist', 'i finished watching {show}', 'start watching {show}', 'i am on season 2 episode 5 of {show}',
    'remove {show} from my watchlist', 'put {show} on my watching list', 'go back an episode of {show}', 'i just watched {show}', 'i want to watch {show}', 'add {show} to the list of shows i want to see',
    'set {show} to season 3 episode 4', 'i watched all of {show}', 'drop {show} from my shows',
]
T['youtube_search'] = [
    'find videos about {topic}', 'play {topic} on youtube', 'youtube {topic}', 'search youtube for {topic}', 'show me videos of {topic}', 'any videos on {topic}', 'find a video on {topic}',
    'look up {topic} on youtube', 'watch {topic} on youtube', 'show me tutorials on {topic}', 'get me {topic} videos', 'i want to watch {topic}', 'put on some {topic}', 'videos about {topic}',
    'search for {topic} videos', 'find a tutorial on {topic}', 'youtube search for {topic}', 'pull up {topic} on youtube',
]
T['web_search'] = [
    'search the web for {topic}', 'google {topic}', 'look up {topic} online', 'search for {topic}', 'search online for {topic}', 'find information on {topic}', 'web search {topic}', 'look this up {topic}',
    'can you search the internet for {topic}', 'find me articles about {topic}', 'search {topic}', 'what does the web say about {topic}', 'find out about {topic}', 'dig up info on {topic}',
    'research {topic} for me', 'find the latest on {topic}', 'check online for {topic}', 'look into {topic}', 'get me the best results for {topic}', 'duckduckgo {topic}',
]
T['define'] = [
    'what is {thing}', 'who was {thing}', 'tell me about {thing}', 'what does {thing} mean', 'define {thing}', 'explain {thing}', 'who is {thing}', 'what are {thing}', 'capital of {thing}',
    'how tall is {thing}', 'when was {thing}', 'where is {thing}', 'what is the meaning of {thing}', 'give me a summary of {thing}', 'wikipedia {thing}', 'how does {thing} work', 'history of {thing}',
    'what is the population of {thing}', 'tell me some facts about {thing}', 'why is {thing} important', 'describe {thing}',
]

T['unknown'] = [
    'tell me a joke', 'write me a poem', 'write an essay on {thing}', 'write code for a website', 'asdf', 'qwerty', 'blah blah', 'hmm', 'what is the meaning of life', 'translate hello to french', 'sing me a song',
    'do my homework', 'what is your favourite colour', 'are you alive', 'give me a recipe for lasagne', 'help me write an email', 'make me a sandwich', 'write a python script', 'what do you think of me',
    'order me a pizza', 'call my mum', 'send a text to jess', 'book me a flight to {place}', 'play a game with me', 'tell me a story', 'create an image of a dog', 'what is the best phone',
    'who will win the election', 'should i buy a house', 'diagnose my cough', 'lol', 'ok', 'um', 'xyz 123', 'the quick brown fox', 'banana', 'right', 'maybe', 'never mind', 'random words purple monkey',
    'write a song about {place}', 'generate a business plan', 'summarise this article', 'what should i name my dog', 'give me life advice', 'solve this riddle', 'draw me a picture', 'text my boss',
    'write a cover letter', 'make a spreadsheet', 'compose an email to {place}', 'rewrite this paragraph',
]

from data_more import EXTRA  # noqa: E402

for _cls, _more in EXTRA.items():
    T[_cls].extend(_more)

# Later batches: many more phrasings per class, the slots they use, and the classes for newer cards.
from data_v3 import EXTRA3, SLOTS3  # noqa: E402
from data_v4 import EXTRA4  # noqa: E402
from data_v5 import EXTRA5, NEW5  # noqa: E402

SLOTS.update(SLOTS3)
for _batch in (EXTRA3, EXTRA4, EXTRA5):
    for _cls, _more in _batch.items():
        T[_cls].extend(_more)
for _cls, _list in NEW5.items():
    T.setdefault(_cls, []).extend(_list)
for _cls in T:
    T[_cls] = list(dict.fromkeys(T[_cls]))

# The order the classes are written to the file (and the order the JS-side code is told about them).
CLASSES = [
    'next_departure', 'open_card', 'ask_card', 'read_list', 'weather', 'traffic', 'time_now', 'media', 'help', 'greet', 'thanks',
    'task_done', 'task_undone', 'task_remove', 'task_add', 'task_clear',
    'topic_news', 'topic_stocks', 'topic_sports', 'topic_calendar', 'topic_popcorn', 'topic_countdown', 'topic_screentime', 'topic_notes',
    'topic_flight', 'topic_gps', 'topic_converter', 'topic_reminders',
    'reminder_add', 'timer_set', 'timer_op', 'stopwatch_op', 'note_add', 'theme_set', 'setting_set', 'cards_fold', 'card_pin', 'go_page',
    'list_add', 'card_power', 'media_control', 'popcorn_op', 'youtube_search', 'web_search', 'define',
    'topic_dictionary', 'calculate', 'topic_excuse', 'date_now',
    'unknown',
]
assert set(CLASSES) == set(T), set(CLASSES) ^ set(T)

# ---------------------------------------------------------------------------------------------------------------- noise
FRONT = ['', '', '', '', '', '', 'hey leaf ', 'hey leaf, ', 'leaf ', 'ok ', 'okay ', 'um ', 'please ', 'hey ', 'so ', 'yeah ', 'uh ', 'leaf, ', 'hi leaf ', 'ok leaf ', 'right so ', 'hey so ', 'okay so ']
BACK = ['', '', '', '', '', '', '', ' please', ' thanks', ' for me', ' real quick', ' mate', ' leaf', ' if you can', ' thank you']


def typo(word: str, rng: random.Random) -> str:
    if len(word) < 5:
        return word
    i = rng.randrange(1, len(word) - 1)
    kind = rng.random()
    if kind < 0.4:
        return word[:i] + word[i + 1:]
    if kind < 0.7:
        return word[:i] + word[i + 1] + word[i] + word[i + 2:] if i + 2 <= len(word) else word
    return word[:i] + word[i] + word[i:]


def fill(template: str, rng: random.Random) -> str:
    out = template
    for slot in SLOTS:
        token = '{' + slot + '}'
        while token in out:
            out = out.replace(token, rng.choice(SLOTS[slot]), 1)
    return out


SYN = [
    ('show me', ['display', 'pull up', 'let me see', 'bring up']), ('tell me', ['let me know', 'give me']), ('what is', ['whats', 'what s']),
    ('how long', ['how much time']), ('turn on', ['switch on', 'enable']), ('turn off', ['switch off', 'disable']), ('remind me', ['ping me', 'nudge me']),
    ('i need', ['i require', 'i have to get']), ('going to', ['gonna']), ('my ', ['the ']), ('right now', ['at the moment', 'currently']), ('open', ['launch']),
]
WRAP = ['can you ', 'could you ', 'would you ', 'can you please ', 'could you please ', 'i would like you to ', 'i want you to ', 'i need you to ', 'would you mind ']


def paraphrase(text: str, rng: random.Random) -> str:
    for a, options in SYN:
        if a in text and rng.random() < 0.3:
            text = text.replace(a, rng.choice(options), 1)
    return text


def noisy(text: str, rng: random.Random) -> str:
    text = paraphrase(text, rng)
    # "can you ..." only fits phrasings that give an instruction, not a question or a statement.
    if rng.random() < 0.18 and re.match(r'^(?:open|show|go|take|turn|switch|set|start|stop|pause|play|skip|add|remove|delete|tick|check|mark|clear|find|search|look|make|create|pin|unpin|remind|read|tell|give|collapse|expand|resume|cancel|reset)', text):
        text = rng.choice(WRAP) + text
    s = rng.choice(FRONT) + text + rng.choice(BACK)
    r = rng.random()
    if r < 0.07:
        s = ' '.join(typo(w, rng) if rng.random() < 0.3 else w for w in s.split())
    if rng.random() < 0.25:
        s = s.replace("'", '').replace('.', '')
    if rng.random() < 0.15:
        s = s.upper() if rng.random() < 0.3 else s.capitalize()
    if rng.random() < 0.2:
        s += rng.choice(['?', '.', '!', ' ?'])
    # Spoken (speech to text) is lower-case without punctuation.
    if rng.random() < 0.25:
        s = s.lower().replace('?', '').replace('!', '')
    return s.strip()


def build(split_seed: int = 7, test_share: float = 0.15, per_template: int = 14):
    """(train, test): lists of (text, class). Test templates are never seen in training."""
    rng = random.Random(split_seed)
    train, test = [], []
    for cls, templates in T.items():
        order = list(templates)
        rng.shuffle(order)
        cut = max(1, int(len(order) * test_share)) if len(order) > 6 else 0
        held, kept = order[:cut], order[cut:]
        for t in kept:
            for _ in range(per_template):
                train.append((noisy(fill(t, rng), rng), cls))
        for t in held:
            for _ in range(4):
                test.append((noisy(fill(t, rng), rng), cls))
    return train, test


def build_all(seed: int = 11, per_template: int = 16):
    """Every template in training (the final model)."""
    rng = random.Random(seed)
    out = []
    for cls, templates in T.items():
        for t in templates:
            for _ in range(per_template):
                out.append((noisy(fill(t, rng), rng), cls))
    return out
