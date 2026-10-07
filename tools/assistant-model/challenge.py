"""Hand-written phrasings that are in NO template (and so in no training data): the honest test of how well a model generalises."""

CHALLENGE = [
    # next_departure
    ('is the 6:15 to fremantle running late', 'next_departure'), ('how long do i have until my bus', 'next_departure'), ('what time is the next ride out of cannington', 'next_departure'),
    ('am i going to make my train if i leave in five', 'next_departure'), ('anything leaving the station soon', 'next_departure'), ('has the midland service gone yet', 'next_departure'),
    # open_card
    ('can you pop open my weather', 'open_card'), ('i wanna look at the stocks card', 'open_card'), ('bring the calendar up', 'open_card'), ('hop to my notes card', 'open_card'), ('get me to the commute card', 'open_card'),
    # ask_card
    ('anything interesting on my calendar card', 'ask_card'), ('how is my screen time card looking', 'ask_card'), ('what is the stocks card telling me', 'ask_card'),
    # read_list
    ('what groceries do i still have to pick up', 'read_list'), ('which chores have i not finished', 'read_list'), ('run me through what is left on the packing list', 'read_list'), ('do i have jobs outstanding', 'read_list'),
    # weather
    ('is it worth taking a brolly', 'weather'), ('how toasty is it going to get this arvo', 'weather'), ('will the washing dry outside today', 'weather'), ('any showers on the way', 'weather'), ('whats it doing out there', 'weather'),
    ('should i bother with a jacket tonight', 'weather'), ('is it freezing in melbourne right now', 'weather'),
    # traffic
    ('how clogged are the roads right now', 'traffic'), ('is the freeway a car park this morning', 'traffic'), ('how long will the school run take today', 'traffic'), ('what is my drive to the airport like', 'traffic'),
    ('will i hit roadworks on the way into the city', 'traffic'),
    # time_now
    ('what is the clock saying in tokyo', 'time_now'), ('is it breakfast time in london yet', 'time_now'), ('can i ring my sister in new york without waking her', 'time_now'), ('how far ahead is sydney', 'time_now'),
    # media
    ('whats this banger called', 'media'), ('who is this singer on my speaker', 'media'), ('which tune is on right now', 'media'),
    # help
    ('what sorts of things can i ask you', 'help'), ('how do i get started with you', 'help'), ('what are you able to do', 'help'),
    # greet / thanks
    ('good day to you leaf', 'greet'), ('hey hey how is it going', 'greet'), ('hello there', 'greet'), ('cheers legend', 'thanks'), ('thanks a million', 'thanks'), ('ace work thanks', 'thanks'),
    # tasks
    ('i grabbed the milk', 'task_done'), ('the bins are out so tick that off', 'task_done'), ('done with the dishes', 'task_done'), ('bread is sorted', 'task_done'),
    ('i have not actually bought the eggs', 'task_undone'), ('put the dentist back on my list', 'task_undone'), ('whoops the milk is not done after all', 'task_undone'),
    ('forget about the bike repair', 'task_remove'), ('get the car wash off my list', 'task_remove'), ('i do not need to ring mum any more', 'task_remove'),
    ('we are nearly out of coffee', 'task_add'), ('put washing powder on the shopping list', 'task_add'), ('i have to book the vet', 'task_add'), ('do not let me forget the parcel', 'task_add'),
    ('clear out everything i have ticked', 'task_clear'), ('tidy up the finished tasks', 'task_clear'),
    # topics
    ('what is the world talking about today', 'topic_news'), ('any big headlines this morning', 'topic_news'), ('are shares up today', 'topic_stocks'), ('did tesla have a good day', 'topic_stocks'), ('is bitcoin tanking', 'topic_stocks'),
    ('did the eagles get up on the weekend', 'topic_sports'), ('who is on the court tonight', 'topic_sports'), ('what was the final score last night', 'topic_sports'),
    ('how packed is my day', 'topic_calendar'), ('am i double booked tomorrow', 'topic_calendar'), ('what meetings are ahead of me', 'topic_calendar'), ('anything in the diary for thursday', 'topic_calendar'),
    ('i need something to binge', 'topic_popcorn'), ('any decent films around', 'topic_popcorn'), ('what episode of severance is next', 'topic_popcorn'),
    ('how many sleeps till christmas', 'topic_countdown'), ('how far off is my birthday', 'topic_countdown'), ('is the holiday close', 'topic_countdown'),
    ('have i been glued to my phone', 'topic_screentime'), ('which app is hogging my time', 'topic_screentime'), ('how much did i scroll today', 'topic_screentime'),
    ('what did i scribble down earlier', 'topic_notes'), ('read back my last note', 'topic_notes'),
    ('is my plane going to be late', 'topic_flight'), ('has qf72 touched down', 'topic_flight'), ('how is my mums flight going', 'topic_flight'),
    ('what suburb am i standing in', 'topic_gps'), ('how quick am i moving', 'topic_gps'), ('which way is north from here', 'topic_gps'),
    ('how many kilometres is 20 miles', 'topic_converter'), ('what is 50 aud in us dollars', 'topic_converter'), ('how many grams are in a pound', 'topic_converter'),
    ('what am i supposed to remember today', 'topic_reminders'), ('is anything past due', 'topic_reminders'), ('what nudges have i set up', 'topic_reminders'),
    # actions
    ('give me a nudge at 6 to take the chicken out', 'reminder_add'), ('ping me tomorrow morning about the rego', 'reminder_add'), ('i need to be told to call the bank at 3', 'reminder_add'),
    ('can you do a 10 minute countdown', 'timer_set'), ('tell me when twenty minutes are up', 'timer_set'), ('egg timer please, four minutes', 'timer_set'),
    ('hold the timer for a sec', 'timer_op'), ('how long is left on my countdown', 'timer_op'), ('shut the timer off', 'timer_op'),
    ('start timing me', 'stopwatch_op'), ('split time please', 'stopwatch_op'), ('stop the clock on my run', 'stopwatch_op'),
    ('jot down that the wifi password is on the fridge', 'note_add'), ('make a note the plumber comes on tuesday', 'note_add'), ('write down the car rego', 'note_add'),
    ('i prefer the dark look', 'theme_set'), ('it is blinding me, go dark', 'theme_set'), ('use the sun theme', 'theme_set'),
    ('i want the cards squished smaller', 'setting_set'), ('stop showing the progress bars', 'setting_set'), ('can you disable live updates', 'setting_set'),
    ('shrink all my cards down', 'cards_fold'), ('open up every one of my cards', 'cards_fold'),
    ('keep the weather on my home screen', 'card_pin'), ('unpin news please', 'card_pin'),
    ('take me to the app list', 'go_page'), ('back to my cards page', 'go_page'), ('show me the home screen', 'go_page'),
    ('start a list for the camping trip', 'list_add'), ('i need a fresh list called birthday ideas', 'list_add'),
    ('add a stocks card', 'card_power'), ('stop updating the news card', 'card_power'), ('i want a traffic widget on root', 'card_power'),
    ('skip this one', 'media_control'), ('go back to the last track', 'media_control'), ('pause my tunes', 'media_control'),
    ('i finished the latest episode of andor', 'popcorn_op'), ('put dune on my watch later list', 'popcorn_op'), ('i am on episode 6 of the bear', 'popcorn_op'),
    ('show me videos of piano tutorials', 'youtube_search'), ('anything on youtube about fixing a bike', 'youtube_search'), ('put on some lofi', 'youtube_search'),
    ('look up the best hiking trails online', 'web_search'), ('find me reviews of the new iphone', 'web_search'), ('google cheap flights to bali', 'web_search'),
    ('who was marie curie', 'define'), ('what is a quasar', 'define'), ('explain how vaccines work', 'define'), ('what is the capital of peru', 'define'),
    # new classes
    ('how would i say thank you in swahili', 'topic_dictionary'), ('what is the spanish word for bread', 'topic_dictionary'), ('word of the day please', 'topic_dictionary'), ('teach me a french word', 'topic_dictionary'),
    ('translate good morning into japanese', 'topic_dictionary'),
    ('what is 18 percent of 240', 'calculate'), ('work out 144 divided by 12', 'calculate'), ('how much is 15 percent tip on 64 dollars', 'calculate'), ('quick maths what is 7 times 8', 'calculate'),
    ('i need a good excuse to skip the party', 'topic_excuse'), ('how do i politely say no to extra work', 'topic_excuse'), ('help me get out of this meeting', 'topic_excuse'),
    ('what day is it today', 'date_now'), ('is it the weekend yet', 'date_now'), ('what is the date tomorrow', 'date_now'), ('which day of the week are we on', 'date_now'),
    # unknown
    ('write me a story about dragons', 'unknown'), ('what is the best pizza topping', 'unknown'), ('call my sister', 'unknown'), ('turn on the torch', 'unknown'), ('tell me a joke about cats', 'unknown'),
    ('purple monkey dishwasher', 'unknown'), ('should i dump my boyfriend', 'unknown'), ('order me some sushi', 'unknown'), ('what is my wifi password', 'unknown'),
]
