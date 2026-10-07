"""
The third batch of phrasings: far more ways to say each thing (indirect, long-winded, terse, spoken). Merged into data.T by
data.py, so {slots} work the same way. Part 1 of 3 (see data_v4.py, data_v5.py).
"""

SLOTS3 = {
    'language': ['swahili', 'french', 'spanish', 'zulu', 'italian', 'german', 'japanese', 'afrikaans', 'portuguese', 'indonesian', 'arabic', 'hindi', 'korean', 'dutch', 'turkish', 'shona', 'xhosa'],
    'word': ['hello', 'thank you', 'water', 'friend', 'good morning', 'where is the toilet', 'how much', 'love', 'cat', 'welcome', 'goodbye', 'please', 'i am hungry', 'beautiful', 'house', 'bread', 'happy birthday', 'sorry', 'hot', 'dog'],
    'sum': ['15 percent of 80', '12 times 9', '144 divided by 12', '250 plus 175', '1000 minus 387', '18 percent of 240', '7 squared', 'the square root of 144', '45 times 3', '99 plus 1', '2 to the power of 10', '15 percent tip on 64', '20 percent off 150', '340 divided by 4', '9 times 8', '1234 plus 4321', '35 percent of 900', '72 divided by 9'],
    'excuse': ['going out tonight', 'working late', 'the party', 'helping with the move', 'another meeting', 'a second helping', 'lending money', 'the group chat', 'joining the committee', 'coming over'],
    'when': ['today', 'tomorrow', 'tonight', 'this weekend', 'this week', 'right now', 'this morning', 'this afternoon', 'on friday', 'next week'],
}

EXTRA3 = {
    'next_departure': [
        'is there a {vehicle} soon', 'what time does the next {vehicle} come', 'next {vehicle} {station}', '{station} {vehicle}', 'when is the next {vehicle} from here', 'when is my next ride',
        'what is the next {vehicle} home', 'i need to get to {station} what is the next {vehicle}', 'how long until i have to leave for the {vehicle}', 'when do i need to be at the station',
        'where is my {vehicle}', 'has the {vehicle} left yet', 'did i miss the {vehicle}', 'can i still make the {vehicle}', 'how many minutes is the {vehicle} away', 'when is the {vehicle} from {station} next',
        'what is the soonest {vehicle} to {station}', 'is the {vehicle} to {station} on time', 'are the {vehicle} running on time', 'are there delays at {station}', 'which {vehicle} should i catch',
        'whats the next {vehicle}', 'next one from {station}', 'times for {station}', '{station} departures', 'train times', 'bus times', 'any {vehicle} in the next ten minutes', 'how long until the next one',
        'when does the next {vehicle} depart', 'i am heading to {station}, when is the next {vehicle}', 'when is the following {vehicle}', 'what is after this {vehicle}', 'when is the {vehicle} after next',
        'how much time do i have before the {vehicle}', 'how soon do i have to leave for the {vehicle}', 'can you check the {vehicle} for me', 'check my commute', 'how is my commute', 'commute update',
        'is my usual {vehicle} running', 'any disruptions on my {vehicle}', 'is there trackwork on the {station} line', 'are there replacement buses',
    ],
    'open_card': [
        'open {card} for me', 'show me the {card} card please', 'i want to check {card}', 'can you open {card}', 'could you show me {card}', 'go straight to {card}', 'take me over to {card}', 'let me look at my {card}',
        'show {card} on screen', 'launch my {card} card', 'open the {card} widget', 'bring {card} to the front', 'give me {card}', 'i would like to see {card}', 'pull {card} up for me', 'take me to my {card}',
        '{card} card', 'my {card}', '{card} please', 'go {card}', 'to {card}', 'view {card}', 'see {card}', 'visit {card}', 'show the {card}', 'where did my {card} card go', 'scroll over to {card}',
        'switch over to my {card} card', 'can i look at the {card} card', 'let us look at {card}', 'let me get to {card}', 'i need to see {card}', 'quick look at {card}', 'hop over to {card}',
    ],
    'ask_card': [
        'what is going on with my {card}', 'any news on {card}', 'what is the latest from {card}', 'tell me what {card} says', 'read me {card}', 'read out {card}', 'what does {card} have for me', 'what is on {card} today',
        'how is {card} going', 'what is {card} showing right now', 'what is {card} telling me', 'i want to know what {card} says', 'check what {card} shows', 'got anything on {card}', 'is {card} saying anything',
        'give me {card}', 'quick update on {card}', 'anything new on {card} {when}', 'what is the deal with {card}', 'run me through {card}', 'brief me on {card}', 'what is happening on {card}',
        'how are things on {card}', 'can you tell me about {card}', 'say what is on {card}', 'what do i have on {card}', 'what is {card} like {when}', 'do i have anything on {card}',
    ],
    'read_list': [
        'what do i need to get', 'what is on my shopping list', 'what is on the list', 'what is on my to do list {when}', 'what do i have to do {when}', 'what is left on my list', 'what have i not done yet',
        'what is unticked', 'which tasks are not done', 'what is still open on my {list} list', 'list the things i need to do', 'what do i need to pick up', 'what am i meant to buy', 'what am i supposed to do {when}',
        'what is next on my list', 'what is the next task', 'what should i do next', 'what is my next task', 'give me my to do list', 'tell me my tasks', 'read out my tasks', 'read the {list} list', 'run through the {list} list',
        'whats on the {list} list', 'anything on the {list} list', 'is there anything on my {list} list', 'do i have any tasks', 'do i have anything to do {when}', 'how long is my to do list', 'how much is left to do',
        'show me what i have left on {list}', 'what is on my {list} list for {when}', 'remind me what i need to buy', 'what do we need from the shops', 'what is the shopping list', 'what is on the {list} checklist',
    ],
    'weather': [
        'i am heading out, will it rain', 'should i take an umbrella', 'do i need a coat {when}', 'is it going to be hot {when}', 'what is the weather like {when}', 'how is the weather looking {when}',
        'what is the weather doing', 'what is it like out', 'how is it outside', 'is it nice out', 'is it nice out {when}', 'what is it like in {place}', 'weather {place}', '{place} weather', 'weather for {when}',
        'is it going to be a scorcher', 'will it be a nice day {when}', 'is it a good day for a walk', 'can i hang the washing out', 'is it beach weather', 'should i wear shorts', 'should i wear a jumper',
        'will i need sunscreen {when}', 'what is the uv index', 'how strong is the sun', 'what is the high {when}', 'how cold does it get {when}', 'is it going to freeze', 'will there be frost',
        'any chance of rain {when}', 'what are the chances of rain', 'percent chance of rain', 'are we getting rain', 'is it going to pour', 'is there a heatwave', 'is a storm coming', 'is it going to be windy {when}',
        'what is the humidity', 'how muggy is it', 'what is the feels like temperature', 'is it hotter {when}', 'is tomorrow going to be warmer', 'what is it going to be like in {place} {when}', 'what is the weather forecast for {place}',
        'is it cloudy', 'is it overcast', 'any sun {when}', 'what time is sunset', 'what time does the sun go down', 'when is sunrise', 'when does it get dark',
    ],
    'traffic': [
        'how long is the drive to {place} right now', 'what is the traffic like to {place}', 'how is traffic {when}', 'is the traffic bad to {place}', 'how long will it take me to get to {place} by car',
        'is it busy on the roads', 'should i leave early for {place}', 'how long to drive home', 'how long is my drive home', 'how long is my drive to work', 'how long is the trip home', 'how long to get home',
        'what is traffic like on the way home', 'what is the traffic like on the freeway', 'is there a crash on the way to {place}', 'any incidents on my route', 'any accidents on the freeway', 'how is the freeway',
        'is the road clear', 'are the roads clear', 'is it gridlocked', 'is there a lot of traffic', 'is traffic heavy', 'is it slow going', 'what is the eta to {place}', 'what time will i get to {place}',
        'what time will i arrive in {place} if i leave now', 'when will i get to {place}', 'how late will i be to {place}', 'will i make it to {place} by {time}', 'what time should i leave for {place}',
        'when do i need to go to get to {place} by {time}', 'drive time {place}', '{place} drive time', 'traffic {place}', 'road conditions', 'how is the road looking', 'is the highway busy', 'is the bridge backed up',
    ],
    'time_now': [
        'what is the time over in {place}', 'what time is it in {place} right now', 'time {place}', '{place} time', 'what time is it there', 'what time is it where my friend is in {place}', 'is it still day in {place}',
        'is it the middle of the night in {place}', 'is it too late to call {place}', 'is it too early to call {place}', 'can i call {place} now', 'what is the time difference with {place}', 'how many hours behind is {place}',
        'how many hours is {place} from here', 'what time is it in {place} when it is {time} here', 'tell me the time in {place}', 'whats the clock say in {place}', 'what time is it down in {place}',
        'check the time in {place}', 'current {place} time', 'got the time in {place}', 'time now', 'time please', 'what time', 'what is the current time', 'what is the time here', 'what time is it here',
    ],
    'media': [
        'what is this song called', 'what is the song that is playing', 'who is the artist', 'who sings this one', 'who is playing', 'whose song is this', 'what album is this from', 'what is this from',
        'which band is this', 'what am i listening to right now', 'what is on the radio', 'what is on my headphones', 'what is playing on spotify', 'what is playing on my phone', 'what is the music right now',
        'name that tune', 'name the song', 'what is the track', 'tell me the song', 'tell me the artist', 'what is this playlist', 'which playlist is this', 'what podcast is this', 'what episode is playing',
        'what is playing in the background', 'what is that i am listening to', 'what music is on', 'song name', 'who is this',
    ],
    'help': [
        'what can you help me with', 'what can you do for me', 'what do you know', 'what are you good at', 'what questions can i ask you', 'what can i ask leaf', 'what can i tell you to do', 'what are your commands',
        'show me the commands', 'give me some ideas', 'give me examples', 'examples please', 'how do i talk to you', 'how do i ask you things', 'teach me how to use this', 'i do not know what to ask', 'what should i ask',
        'what should i say', 'what are you for', 'what is this', 'what is leaf', 'what is leaf assistant', 'how can you help', 'can you help me', 'help me', 'i need some help here', 'what is possible', 'what can i do here',
        'what tricks do you know', 'what else can you do', 'what else can i ask', 'anything else you can do', 'tell me what you can do', 'what is your purpose', 'show me your features',
    ],
    'greet': [
        'hey leaf are you there', 'are you there', 'hello leaf are you awake', 'anyone there', 'leaf', 'hey you', 'hiya leaf', 'good morning leaf', 'good evening leaf', 'good afternoon leaf', 'hey there', 'oi',
        'how is it going', 'hows it going', 'how are things', 'what is up', 'whats up', 'wassup', 'hey how are you going', 'how you going', 'how are you going today', 'g day leaf', 'gday', 'gday mate',
        'hello friend', 'hey buddy', 'hey pal', 'hi friend', 'hello again leaf', 'i am back', 'it is me again', 'long time no see', 'nice to see you', 'nice to meet you', 'pleased to meet you',
    ],
    'thanks': [
        'thanks a bunch', 'thanks so much', 'thanks very much', 'ta muchly', 'cheers for that', 'cheers mate thanks', 'thanks for the help', 'thanks for that', 'thank you very much', 'thank you for your help',
        'that is helpful thanks', 'that helped thanks', 'helpful', 'very helpful', 'great stuff', 'great work', 'good work', 'good stuff', 'nicely done', 'beauty', 'ripper', 'bonza', 'sweet as', 'excellent thanks',
        'fantastic thank you', 'thanks leaf you are great', 'you are great', 'you are awesome', 'you rock', 'love it', 'love that', 'that is perfect', 'that is exactly what i needed', 'spot on', 'nailed it',
    ],
    'task_done': [
        'i have {item}', 'i already did {item}', 'i have already done {item}', 'i have finished {item}', 'finished {item} already', 'i have sorted {item}', '{item} done', '{item} done and dusted', '{item} complete',
        '{item} is sorted', '{item} is finished', '{item} has been taken care of', 'took care of {item}', 'taken care of {item}', 'i just did {item}', 'i just got {item}', 'just picked up {item}', 'just bought {item}', 'picked up {item}',
        'got {item} at the shops', 'ticked {item} off', 'ticked off {item} on the {list} list', 'cross {item} off', 'check {item} off', 'check off {item} on the {list} list', 'mark {item} as bought', 'tick off {item} please',
        'please mark {item} done', 'can you tick off {item}', 'could you cross {item} off for me', 'set {item} as done', 'flag {item} as done', 'i ticked {item}', 'consider {item} done',
    ],
    'task_undone': [
        'i have not done {item}', 'i have not finished {item}', 'i forgot to do {item}', 'not yet {item}', '{item} is not done yet', '{item} still needs doing', '{item} is still outstanding', 'reopen the task {item}',
        'mark {item} as not finished', 'mark {item} as still to do', 'set {item} back to not done', 'put {item} back on my {list} list', 'untick {item} on my list', 'uncheck {item} on the {list} list', 'unmark {item} please',
        'i made a mistake, {item} is not done', 'oops i ticked {item} by mistake', 'i ticked {item} by accident', 'that was a mistake, bring back {item}', 'undo that, {item}', 'i still have to {item}', 'actually i still need {item}',
        'i did not buy {item}', 'i did not get {item} after all', 'i could not get {item}', 'they did not have {item}', 'they were out of {item}', '{item} was out of stock',
    ],
    'task_remove': [
        'delete {item} from the list', 'remove {item} from the list', 'take {item} off', 'get {item} off the list', 'strike {item}', 'strike {item} off', 'cancel {item}', 'cancel {item} on my list', 'scrap {item} from my {list} list',
        'drop {item} from the {list} list', 'bin the {item} task', 'delete the {item} task', 'erase {item} from my list', 'wipe {item} from the list', 'remove the {item} item', 'remove {item} please', 'delete {item} please',
        'i do not want {item} on the list', 'i do not need to buy {item}', 'no longer need {item}', 'we do not need {item} now', 'forget the {item} task', 'never mind {item}', 'never mind about {item}', 'forget about {item} on my list',
        'take {item} out of the {list} list', 'remove {item} from my to do list', 'delete {item} from my to do list', 'clear {item} off', 'get rid of the {item} task', 'lose {item}',
    ],
    'task_add': [
        'add {item} to the {list} list', 'add {item} to my to do list', 'add {item} to my tasks', 'put {item} on my to do list', 'put {item} on my list', 'put {item} in my {list} list', 'stick {item} on my list',
        'can you put {item} on the list', 'please add {item} to my list', 'could you add {item} to the {list} list', 'i need to add {item}', 'i want to add {item} to my list', 'new item {item}', 'new item {item} on the {list} list',
        'add it, {item}', 'buy {item} later', 'get {item} later', 'pick up {item} later', 'pick {item} up on the way home', 'i must {item}', 'i have got to {item}', 'i ought to {item}', 'i need to remember to {item}',
        'remember {item}', 'do not forget {item}', 'do not let me forget {item}', 'make sure i {item}', 'make sure i do not forget to {item}', 'we are low on {item}', 'we have run out of {item}', 'there is no {item} left',
        'no more {item}', 'running low on {item}', 'need more {item}', 'we need {item} from the shops', 'get some {item}', 'grab some {item}', 'shopping list {item}', '{item} to the shopping list', 'task {item}',
        'to do list {item}', 'add task {item}', 'create a task {item}', 'make a task to {item}', 'make a new task {item}', 'write {item} on the {list} list', 'put down {item}',
    ],
    'task_clear': [
        'clear the ticked ones', 'clear all the ticked tasks', 'remove the completed tasks', 'delete completed tasks', 'delete all the ticked items', 'get rid of finished tasks', 'clear done tasks', 'clear done items',
        'clear everything i have done', 'remove finished items', 'tidy up my tasks', 'tidy up the {list} list', 'clean the {list} list', 'clean up the done tasks', 'empty the done pile', 'wipe all the ticked tasks', 'sweep the completed ones',
        'remove what is ticked', 'delete what is done', 'bin the done tasks', 'remove everything that is done', 'clear completed items from the {list} list', 'clear the finished ones off my list', 'purge the done tasks',
    ],
}
