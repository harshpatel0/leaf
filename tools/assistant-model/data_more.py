"""More phrasings per class (merged into data.T). Same {slot} syntax as data.py."""

EXTRA = {
    'next_departure': [
        'when is the next {vehicle} coming', 'how soon is the next {vehicle}', 'when does the {vehicle} get to {station}', 'what time is my {vehicle} home', 'when can i get a {vehicle} from {station}',
        'what is the next {vehicle} to {station} from here', 'will i catch the {vehicle}', 'when is the next service from {station}', 'is the {vehicle} to {station} delayed', 'what is the wait for the {vehicle}',
        'how many minutes till the {station} {vehicle}', 'any {vehicle} to {station} soon', 'when is the {vehicle} due at {station}', 'what time is the {vehicle} to {station} tonight',
        'when is the first {vehicle} to {station}', 'what is my next ride home', 'when do i have to head to the station', 'when does the next service leave', 'how long is the wait at {station}',
    ],
    'open_card': [
        'find my {card} card for me', 'i want to look at {card}', 'bring the {card} card up', 'go and show me {card}', 'jump straight to {card}', 'open {card} please', 'switch me over to {card}',
        'can i have a look at {card}', 'get {card} up on screen', 'open that {card} card', 'let us see the {card}', 'back to {card}', 'show the {card} widget', 'open my {card} widget',
        'put {card} in front of me', 'where is {card}', 'scroll down to {card}', 'go to the {card} section',
    ],
    'ask_card': [
        'how is traffic', 'how is music now', 'how is my {card} looking', 'what is up with {card}', 'what is {card} like today', 'give me the {card} rundown', 'what is the {card} situation', 'any change on {card}',
        'is there anything new on {card}', 'whats going on with {card}', 'news on {card}', '{card} update', '{card} status', '{card} please', 'what is the story with {card}', 'how are we looking on {card}',
        'what does the {card} card have', 'fill me in on {card}', 'what is {card} up to',
    ],
    'read_list': [
        'read my wishlist list', 'what do i have to do today', 'what have i got on my list', 'list everything i need to do', 'what is on the {list} list now', 'what is on for {list}', 'tell me what is on my {list} list',
        'show me what is left to buy', 'what is still to be done', 'what are my to dos', 'read me my tasks', 'any tasks left', 'any chores left', 'what is my {list} list', 'what is pending on my list',
        'what is on my agenda list', 'run through my {list} list', 'what is on the {list} checklist', 'how long is my {list} list',
    ],
    'weather': [
        'is it going to storm', 'will there be a storm', 'is it going to be a nice day', 'how is it out', 'what is it doing outside', 'what is the sky like', 'do i need sunscreen', 'is it a hot one today',
        'is it going to be warm tomorrow', 'will it be cold tonight', 'how cold will it get tonight', 'what is the high today', 'what is the low tonight', 'any rain this week', 'is rain coming',
        'should i hang the washing out', 'is it jumper weather', 'will it be wet tomorrow', 'what is the wind like', 'weather report', 'whats it like out there in {place}',
    ],
    'traffic': [
        'what is the best time to leave for {place}', 'best time to leave for {place}', 'when is the best time to drive to {place}', 'is it worth leaving now for {place}', 'how long does it take to get to {place} right now',
        'will i be late to {place}', 'how long is the trip to {place}', 'what is the commute like', 'is there a delay on the way to {place}', 'how is the road to {place}', 'what is the quickest way to {place}',
        'how long would it take me to drive home', 'is there a jam on the freeway', 'traffic report', 'any accidents', 'how busy are the roads',
    ],
    'time_now': [
        'how late is it in {place}', 'what is the time in {place} right now', 'what time is it for them in {place}', 'tell me what time it is', 'what is the clock say', 'what hour is it', 'is it late',
        'what time is it over there', 'time check', 'what is the local time in {place}', 'whats the time over in {place}', 'how many hours ahead is {place}', 'what time is it in {place} at the moment',
    ],
    'media': [
        'which album is this', 'what is this track called', 'whats this tune', 'what is this tune', 'who sings that', 'what is the name of this song', 'what is that track', 'what artist is this', 'name this song',
        'who is this by', 'what is currently playing', 'what is on the speaker', 'what am i hearing', 'what is the music', 'tell me what song this is', 'which song is this', 'what is this playing',
    ],
    'greet': ['howdy', 'hello there leaf', 'hey hey', 'hi hi', 'heya', 'hello again', 'hey again', 'good day', 'ello', 'hey buddy', 'hi assistant', 'hello assistant', 'greetings', 'hey mate', 'hello hello', 'morning leaf', 'evening leaf', 'hey leaf how are you', 'hi how are you'],
    'thanks': ['brilliant thanks', 'legend thanks', 'you legend', 'you are the best', 'that was great', 'perfect', 'awesome', 'amazing', 'thanks mate', 'ta heaps', 'cheers leaf', 'good one', 'sweet thanks', 'nice work', 'wonderful', 'thank you so much', 'that works thanks', 'much appreciated', 'top job', 'ace'],
    'task_done': [
        'i picked up {item}', 'i have picked up {item}', 'already bought {item}', 'i grabbed {item}', 'got {item} now', 'bought {item}', '{item} has been done', 'that is {item} sorted', 'sorted {item}', 'ive done {item}',
        'i completed {item}', 'we got {item}', 'got it, {item}', 'i have {item} now', 'we have {item} now', 'tick {item} off the {list} list', 'finished with {item}', 'it is done, {item}',
    ],
    'task_undone': [
        'i did not get {item}', 'i have not bought {item}', 'actually i did not do {item}', 'put {item} back', 'we still need {item}', '{item} is still to do', 'bring {item} back onto the list', 'untick {item} on the {list} list',
        'i did not finish {item}', 'not done yet, {item}', 'we forgot {item}', 'i never got {item}', 'mark {item} as to do again', 'undo the tick on {item}',
    ],
    'task_remove': [
        'i do not need {item} anymore', 'we do not need {item} any more', 'cancel {item}', 'cancel the task {item}', 'remove {item} please', 'no need for {item} any more', 'strike {item} off the list', 'bin {item} from my list',
        'delete the task {item}', 'take out {item}', 'forget {item}', 'drop {item}', 'lose {item} from the {list} list', 'get {item} off my list', 'erase {item}', 'remove {item} from the {list} list',
    ],
    'task_add': [
        'we are out of {item}', 'we ran out of {item}', 'we need more {item}', 'pick up {item}', 'get {item}', 'grab {item} on the way home', 'do not forget {item}', 'add {item} to the shopping list', 'write {item} on my list',
        'put {item} down', 'list {item}', 'add to my list {item}', 'i have to remember {item}', 'jot {item} on the {list} list', 'make a note to {item}', 'new to do {item}', 'to do {item}', 'add a to do for {item}',
        'i should {item}', 'got to {item}', 'must {item}', 'add {item} to tasks', 'add {item} to my to do list',
    ],
    'task_clear': ['delete the completed ones', 'remove the completed tasks', 'clean out the ticked ones', 'clear the finished stuff', 'delete done tasks', 'clear done', 'remove done items', 'clear everything i have ticked off', 'sweep the completed tasks'],
    'topic_news': [
        'news update', 'what is going on in the world', 'what is happening in the world today', 'what is in the headlines', 'what are the headlines', 'what is making news', 'any big news', 'what happened today',
        'what is the latest', 'give me the news', 'show me the news', 'news please', 'whats the news', 'tell me the news', 'anything happening in the news', 'any news worth knowing',
    ],
    'topic_stocks': [
        'how is {stock} going today', 'is {stock} doing well', 'what is {stock} stock at', 'check my stocks', 'my stocks', 'my portfolio', 'how are the shares', 'what are shares doing', 'stock market update',
        'is the stock market up', 'is the stock market down', 'did {stock} go up', 'did {stock} drop', 'share price for {stock}', '{stock} share price', 'what is {stock} worth now', 'how much is {stock}',
    ],
    'topic_sports': [
        'who won the game last night', 'who won last night', 'did {team} win last night', 'what was the final score', 'what is the score of the game', 'how did the game go', 'who is winning', 'any scores',
        'is there a game on today', 'what games are on tonight', 'when is the next game', 'did we win', 'what is the {league} ladder look like', '{league} results', '{team} next match', '{team} fixture',
    ],
    'topic_calendar': [
        'what is my afternoon looking like', 'what is my morning looking like', 'do i have any meetings', 'do i have meetings today', 'any meetings today', 'what meetings do i have', 'what is my week like', 'am i free tomorrow',
        'am i free this afternoon', 'what is on this arvo', 'what am i doing tomorrow', 'what is happening on friday', 'do i have anything booked', 'what is booked in', 'when is my next call', 'what is on later today',
    ],
    'topic_popcorn': [
        'any new series', 'any new shows', 'any new movies', 'what tv am i following', 'what am i watching at the moment', 'which shows am i watching', 'what is next in my queue', 'what is in my watch list',
        'what should i watch tonight', 'what is good to watch', 'recommend a movie', 'recommend a show', 'what film should i see', 'what is my next episode', 'what episode is next', 'where did i get up to in {show}',
    ],
    'topic_countdown': [
        'when is the exam', 'when is my birthday', 'when is {event}', 'how long until the exam', 'how many days until my birthday', 'how many days to {event}', 'how long is it until {event}', 'is {event} soon',
        'how close is {event}', 'how much longer until {event}', 'what is the countdown', 'show my countdowns', 'how many days are left', 'time until {event}',
    ],
    'topic_screentime': ['how much have i been on my phone', 'how long was i on my phone', 'how much time did i spend on my phone', 'my screen time', 'screen time today', 'show me my screen time', 'phone use today', 'what apps did i use today', 'what is my top app'],
    'topic_notes': [
        'what did i jot down', 'what did i write down', 'what did i save in my notes', 'what is in my latest note', 'read me my last note', 'show my notes', 'what was in that note', 'pull up my notes', 'what did i write about {item}',
        'what notes have i got', 'what are my notes', 'notes please',
    ],
    'topic_flight': ['how is my flight', 'is my flight on time', 'how is {flight}', 'any delay on my flight', 'status of my flight', 'is my plane on time', 'when does my flight land', 'when is my flight', 'is {flight} late', 'has {flight} left', 'where is the plane'],
    'topic_gps': [
        'show me where i am', 'where am i right now', 'where are we', 'what is my current speed', 'how fast is this going', 'what altitude am i at', 'what is my elevation', 'what direction am i facing', 'show my position', 'which way is north',
        'what is around me', 'where exactly am i', 'tell me where i am',
    ],
    'topic_converter': ['how many {n} dollars in euros', 'what is {n} usd in aud', 'convert {n} kilos to pounds', 'how much is {n} euros in dollars', 'what is {n} miles in km', '{n} inches in cm', 'how many ml in a cup', 'how many grams in an ounce', 'what is the rate for aud to usd'],
    'topic_reminders': ['what reminders have i got', 'what is on my reminders', 'any reminders for today', 'what reminders are set', 'what is due soon', 'what do i have due', 'do i have anything due', 'what is overdue now', 'what did i ask you to remind me about', 'list my reminders'],
    'reminder_add': [
        'remind me {time} to {item}', 'remind me to {item}', 'remind me about {item}', 'set a reminder {time}', 'set me a reminder to {item}', 'create a reminder for {item} {time}', 'i want a reminder to {item} {time}', 'alert me to {item} {time}',
        'make sure i {item} {time}', 'buzz me {time} to {item}', 'tell me {time} to {item}', 'notify me {time} to {item}', 'reminder to {item} {time}', 'reminder: {item} {time}', 'set an alarm to {item} {time}',
    ],
    'timer_set': [
        'set a timer for {duration}', 'timer for {duration}', 'start a timer', 'set a timer', 'start the timer for {duration}', 'a {duration} timer please', 'count {duration}', 'countdown {duration}', 'give me {duration} on the clock',
        'time me for {duration}', 'set an alarm for {duration}', 'beep in {duration}', 'timer {duration} go', 'start {duration} countdown', 'set a kitchen timer for {duration}', 'ring in {duration}', 'ping me in {duration}',
    ],
    'timer_op': ['pause timer', 'stop timer', 'cancel my timer', 'resume timer', 'reset my timer', 'how long left', 'how much longer on the timer', 'how long until the timer goes off', 'turn the timer off', 'halt the timer', 'clear the timer', 'is the timer still going', 'time left'],
    'stopwatch_op': ['start stopwatch', 'stop stopwatch', 'reset stopwatch', 'start the stop watch', 'stop the stop watch', 'lap it', 'mark lap', 'new lap', 'get a lap', 'time this', 'start timing', 'clear the stop watch', 'pause stopwatch'],
    'note_add': ['note {item}', 'note to self {item}', 'write {item} in my notes', 'add {item} to my notes', 'save a note saying {item}', 'put {item} in a note', 'make a note {item}', 'take a note: {item}', 'new note: {item}', 'write down {item}', 'remember {item} in notes', 'jot {item}'],
    'theme_set': ['dark mode', 'light mode', 'dark theme', 'light theme', 'focus theme', 'sun theme', 'go dark', 'go light', 'make it dark', 'make it light', 'switch to dark mode', 'switch to light mode', 'turn on dark mode', 'turn on light mode', 'use the {theme} theme', 'change to {theme}', 'make the app {theme}'],
    'setting_set': [
        'turn {setting} off', 'turn {setting} on', 'hide {setting}', 'show {setting}', 'switch {setting} off', 'switch {setting} on', 'disable {setting}', 'enable {setting}', 'make {setting} on', 'make {setting} off', 'can you enable {setting}',
        'change {setting}', 'change my root settings', 'i do not want {setting}', 'i want {setting}', 'stop {setting}', 'start {setting}', 'set root to compact', 'make root cards compact', 'compact the cards', 'make cards bigger', 'make the cards roomy',
    ],
    'cards_fold': ['collapse the cards', 'fold the cards', 'fold every card', 'expand the cards', 'open the cards', 'open every card up', 'collapse them all', 'expand them all', 'close all the cards', 'shrink the cards', 'unfold every card', 'collapse my root', 'expand my root'],
    'card_pin': [
        'pin {card}', 'pin my {card}', 'unpin {card}', 'unpin my {card}', 'pin {card} to the top', 'pin the {card} card to tiles', 'take {card} off tiles', 'take the {card} card off tiles', 'remove {card} from tiles', 'put {card} on my home screen',
        'stick {card} on tiles', 'keep the {card} card on tiles', 'pin {card} up', 'get {card} off my home screen', 'pin {card} for me', 'unpin the {card}', 'pull {card} off tiles', 'show {card} on tiles',
    ],
    'go_page': ['go to root', 'go to tiles', 'go to the drawer', 'go to apps', 'take me to apps', 'show the app drawer', 'show me the drawer', 'back to the home screen', 'take me to tiles', 'switch to root', 'switch to the drawer', 'open all apps', 'go to my apps'],
    'list_add': ['make a list called {name}', 'new list called {name}', 'create {name} list', 'start a list for {name}', 'add a list named {name}', 'make a new list for {name}', 'create a new to do list for {name}', 'i need a new list for {name}', 'make a {name} to do list', 'new {name} list'],
    'card_power': [
        'turn on {card}', 'turn off {card}', 'turn off the {card} card', 'turn on the {card} card', 'add {card} card', 'add a {card} card', 'add {card} to root', 'i want a {card} card', 'create a {card} card', 'make a {card} card', 'get me a {card} card',
        'switch off {card}', 'switch on {card}', 'disable the {card} card', 'enable the {card} card', 'put a {card} card on root', 'bring back {card}', 'remove {card} from my cards', 'hide the {card} card', 'show the {card} card',
    ],
    'media_control': ['keep playing', 'play on', 'carry on playing', 'pause it', 'play it', 'skip it', 'next one', 'play the next one', 'play the last one', 'go back', 'previous one', 'stop playing', 'stop the song', 'pause music', 'play music', 'skip song', 'pause the track', 'play the track', 'start the music', 'turn the music up'],
    'popcorn_op': [
        'i am on season {n} episode {n} of {show}', 'i am up to episode {n} of {show}', 'just watched an episode of {show}', 'watched the latest {show}', 'finished {show}', 'i finished {show}', 'put {show} on my watchlist', 'add {show} to my watch list',
        'put {show} in watching', 'i started {show}', 'start {show}', 'i am watching {show} now', 'take {show} off my watchlist', 'remove {show} from my list', 'mark {show} watched', 'next episode of {show} done',
    ],
    'youtube_search': [
        'show me {topic} videos', 'find {topic} on youtube', 'youtube {topic} videos', 'play {topic}', 'find a {topic} video', 'i want to watch {topic} videos', 'any {topic} videos', 'search {topic} on youtube', 'get me a video of {topic}',
        'look for {topic} videos', 'find me {topic} tutorials', 'youtube for {topic}', 'show {topic} clips', 'find me a {topic} video on youtube', 'put on {topic} on youtube', 'pull up some {topic} videos',
    ],
    'web_search': [
        'search for {topic}', 'search the web for {topic}', 'look up {topic}', 'google {topic} for me', 'find out about {topic} online', 'look {topic} up on the web', 'web search for {topic}', 'search online about {topic}', 'find articles on {topic}',
        'find info about {topic}', 'find more about {topic}', 'dig into {topic}', 'go online and find {topic}', 'check the web for {topic}', 'research {topic}', 'search the internet for {topic}', 'dig up info on {topic}', 'find sources about {topic}',
    ],
    'define': [
        'what is {thing}', 'what is {thing} exactly', 'who was {thing}', 'who is {thing}', 'what does {thing} mean', 'meaning of {thing}', 'definition of {thing}', 'explain {thing} to me', 'tell me about {thing}', 'how tall is {thing}',
        'when was {thing}', 'when did {thing} happen', 'where is {thing}', 'how big is {thing}', 'how old is {thing}', 'what is the capital of {thing}', 'what is {thing} used for', 'why does {thing} matter', 'what is the history of {thing}',
        'give me facts about {thing}', 'how does {thing} work', 'what causes {thing}',
    ],
    'unknown': [
        'are you alive', 'are you a robot', 'are you real', 'do you have feelings', 'what is your name', 'who made you', 'what is the meaning of life', 'random words purple monkey', 'purple monkey dishwasher', 'blorp', 'flibbertigibbet nonsense',
        'tell me something funny', 'tell me a fun fact', 'what is the best pizza topping', 'am i pretty', 'do you like me', 'what is two plus two plus a banana', 'write my assignment', 'write a haiku', 'make up a story', 'say something',
        'what should i have for dinner', 'what should i wear', 'should i quit my job', 'how do i get rich', 'what is the best movie ever', 'which is better ios or android', 'do you know kung fu', 'can you dance', 'repeat after me hello',
        'rap for me', 'meow', 'bark', 'ha ha', 'wow', 'hmm okay', 'nothing', 'forget it', 'whatever', 'dunno', 'who knows', 'what am i thinking', 'guess a number', 'flip a coin', 'roll a dice',
    ],
}
