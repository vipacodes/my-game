-- Quiz Duel overhaul migration (2026-12-07)
-- 1. Add created_at to quiz_questions and create quiz_seen_questions (RLS enabled).
-- 2. Upgrade/clean all 68 existing quiz_questions rows (100% verified 4-option rows).
-- 3. Insert 213 new unique 4-option questions (281 total across 12 balanced categories).
-- 4. Sync quiz_questions_id_seq, update Quiz Duel blurb, and close stale practice room #42.

BEGIN;

ALTER TABLE public.quiz_questions
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();

CREATE TABLE IF NOT EXISTS public.quiz_seen_questions (
  user_id BIGINT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  question_id BIGINT NOT NULL REFERENCES public.quiz_questions(id) ON DELETE CASCADE,
  room_id BIGINT REFERENCES public.game_rooms(id) ON DELETE SET NULL,
  seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, question_id)
);

CREATE INDEX IF NOT EXISTS idx_quiz_seen_user
  ON public.quiz_seen_questions (user_id, seen_at DESC);

-- Mirror repository RLS posture: RLS enabled with 0 public PostgREST policies
-- (application accesses Postgres directly via pooled DATABASE_URL).
ALTER TABLE public.quiz_seen_questions ENABLE ROW LEVEL SECURITY;

-- Update existing 68 rows in place to preserve historical IDs 1..68.
UPDATE public.quiz_questions SET category='Nigeria', kind='mcq', prompt='What is the capital of Nigeria?', answer='Abuja', options_json='["Lagos","Abuja","Kano","Ibadan"]', difficulty=1, active=1 WHERE id=1;
UPDATE public.quiz_questions SET category='Africa', kind='mcq', prompt='What is the capital of Ghana?', answer='Accra', options_json='["Kumasi","Tamale","Accra","Takoradi"]', difficulty=1, active=1 WHERE id=2;
UPDATE public.quiz_questions SET category='Africa', kind='mcq', prompt='What is the capital of Kenya?', answer='Nairobi', options_json='["Mombasa","Kisumu","Kampala","Nairobi"]', difficulty=1, active=1 WHERE id=3;
UPDATE public.quiz_questions SET category='Africa', kind='mcq', prompt='Which African lake is the largest on the continent by area?', answer='Lake Victoria', options_json='["Lake Tanganyika","Lake Victoria","Lake Malawi","Lake Chad"]', difficulty=2, active=1 WHERE id=4;
UPDATE public.quiz_questions SET category='Geography', kind='mcq', prompt='What is the largest hot desert in the world?', answer='Sahara', options_json='["Gobi","Kalahari","Sahara","Arabian"]', difficulty=1, active=1 WHERE id=5;
UPDATE public.quiz_questions SET category='Africa', kind='mcq', prompt='What is the highest mountain in Africa?', answer='Kilimanjaro', options_json='["Mount Kenya","Atlas Peak","Mount Meru","Kilimanjaro"]', difficulty=1, active=1 WHERE id=6;
UPDATE public.quiz_questions SET category='Nigeria', kind='mcq', prompt='How many states does Nigeria have?', answer='36', options_json='["30","32","36","38"]', difficulty=1, active=1 WHERE id=7;
UPDATE public.quiz_questions SET category='Geography', kind='mcq', prompt='What is the largest ocean on Earth?', answer='Pacific', options_json='["Atlantic","Pacific","Indian","Arctic"]', difficulty=1, active=1 WHERE id=8;
UPDATE public.quiz_questions SET category='Geography', kind='mcq', prompt='Which country has the largest population in the world?', answer='India', options_json='["China","United States","Indonesia","India"]', difficulty=1, active=1 WHERE id=9;
UPDATE public.quiz_questions SET category='Geography', kind='mcq', prompt='What is the capital of Japan?', answer='Tokyo', options_json='["Kyoto","Osaka","Tokyo","Yokohama"]', difficulty=1, active=1 WHERE id=10;
UPDATE public.quiz_questions SET category='Science', kind='mcq', prompt='What is the chemical symbol for gold?', answer='Au', options_json='["Ag","Gd","Go","Au"]', difficulty=2, active=1 WHERE id=11;
UPDATE public.quiz_questions SET category='Science', kind='mcq', prompt='Which planet is known as the Red Planet?', answer='Mars', options_json='["Venus","Mars","Mercury","Jupiter"]', difficulty=1, active=1 WHERE id=12;
UPDATE public.quiz_questions SET category='Maths & Logic', kind='mcq', prompt='How many minutes are there in a full 24-hour day?', answer='1440', options_json='["1200","1360","1440","1540"]', difficulty=2, active=1 WHERE id=13;
UPDATE public.quiz_questions SET category='Maths & Logic', kind='mcq', prompt='What is the square root of 144?', answer='12', options_json='["11","12","13","14"]', difficulty=1, active=1 WHERE id=14;
UPDATE public.quiz_questions SET category='Science', kind='mcq', prompt='How many bones are in the adult human body?', answer='206', options_json='["186","196","206","216"]', difficulty=2, active=1 WHERE id=15;
UPDATE public.quiz_questions SET category='Maths & Logic', kind='mcq', prompt='What is the smallest prime number?', answer='2', options_json='["0","1","2","3"]', difficulty=2, active=1 WHERE id=16;
UPDATE public.quiz_questions SET category='History', kind='mcq', prompt='In which year did Nigeria gain independence?', answer='1960', options_json='["1957","1960","1963","1966"]', difficulty=1, active=1 WHERE id=17;
UPDATE public.quiz_questions SET category='Nigeria', kind='mcq', prompt='What is the official language of Nigeria?', answer='English', options_json='["French","Hausa","Yoruba","English"]', difficulty=1, active=1 WHERE id=18;
UPDATE public.quiz_questions SET category='History', kind='mcq', prompt='Which West African mancala board game is traditionally played with seeds?', answer='Oware', options_json='["Senet","Oware","Go","Carrom"]', difficulty=3, active=1 WHERE id=19;
UPDATE public.quiz_questions SET category='Sport', kind='mcq', prompt='How long is a standard regulation football (soccer) match excluding stoppage time?', answer='90 minutes', options_json='["60 minutes","80 minutes","90 minutes","100 minutes"]', difficulty=1, active=1 WHERE id=20;
UPDATE public.quiz_questions SET category='Sport', kind='mcq', prompt='Which country won the 2018 FIFA World Cup?', answer='France', options_json='["Croatia","Brazil","Germany","France"]', difficulty=2, active=1 WHERE id=21;
UPDATE public.quiz_questions SET category='Sport', kind='mcq', prompt='How many points is a try worth in rugby union?', answer='5', options_json='["3","4","5","6"]', difficulty=3, active=1 WHERE id=22;
UPDATE public.quiz_questions SET category='Emoji', kind='emoji', prompt='🗼 🥐 🍷', answer='France', options_json='["Italy","France","Spain","Greece"]', difficulty=1, active=1 WHERE id=23;
UPDATE public.quiz_questions SET category='Emoji', kind='emoji', prompt='🍣 🗻 🏯', answer='Japan', options_json='["China","Thailand","Japan","South Korea"]', difficulty=1, active=1 WHERE id=24;
UPDATE public.quiz_questions SET category='Emoji', kind='emoji', prompt='🦘 🐨 🏄', answer='Australia', options_json='["New Zealand","South Africa","Brazil","Australia"]', difficulty=2, active=1 WHERE id=25;
UPDATE public.quiz_questions SET category='Emoji', kind='emoji', prompt='🍁 🛷 🏒', answer='Canada', options_json='["Canada","Norway","Sweden","Finland"]', difficulty=2, active=1 WHERE id=26;
UPDATE public.quiz_questions SET category='Emoji', kind='emoji', prompt='🐻 ❄️ 🪆', answer='Russia', options_json='["Poland","Russia","Ukraine","Germany"]', difficulty=2, active=1 WHERE id=27;
UPDATE public.quiz_questions SET category='Emoji', kind='emoji', prompt='🗽 🍎 🏙️', answer='New York', options_json='["Los Angeles","Chicago","New York","Miami"]', difficulty=1, active=1 WHERE id=28;
UPDATE public.quiz_questions SET category='Emoji', kind='emoji', prompt='🏔️ 🧀 🍫 🕰️', answer='Switzerland', options_json='["Austria","Norway","Netherlands","Switzerland"]', difficulty=3, active=1 WHERE id=29;
UPDATE public.quiz_questions SET category='Emoji', kind='emoji', prompt='🐫 🕌 🏜️ 🌇', answer='Dubai', options_json='["Dubai","Cairo","Doha","Riyadh"]', difficulty=2, active=1 WHERE id=30;
UPDATE public.quiz_questions SET category='Emoji', kind='emoji', prompt='👑 🎡 🚌 ☔', answer='London', options_json='["Paris","London","Berlin","Rome"]', difficulty=1, active=1 WHERE id=31;
UPDATE public.quiz_questions SET category='Emoji', kind='emoji', prompt='💃 🎸 ☀️ 🏖️', answer='Spain', options_json='["Portugal","Greece","Spain","Italy"]', difficulty=2, active=1 WHERE id=32;
UPDATE public.quiz_questions SET category='Emoji', kind='emoji', prompt='🌮 🌵 🪅 🌶️', answer='Mexico', options_json='["Colombia","Peru","Chile","Mexico"]', difficulty=2, active=1 WHERE id=33;
UPDATE public.quiz_questions SET category='Emoji', kind='emoji', prompt='🦖 🏝️ 🚙 🎬', answer='Jurassic Park', options_json='["Jurassic Park","Godzilla","King Kong","Jumanji"]', difficulty=2, active=1 WHERE id=34;
UPDATE public.quiz_questions SET category='Emoji', kind='emoji', prompt='🧙‍♂️ 💍 🔥 🎬', answer='The Lord of the Rings', options_json='["Harry Potter","The Lord of the Rings","The Hobbit","Narnia"]', difficulty=2, active=1 WHERE id=35;
UPDATE public.quiz_questions SET category='Emoji', kind='emoji', prompt='🧊 🚢 🌊 🎬', answer='Titanic', options_json='["Poseidon","The Perfect Storm","Titanic","Life of Pi"]', difficulty=2, active=1 WHERE id=36;
UPDATE public.quiz_questions SET category='Emoji', kind='emoji', prompt='🍔 🍟 🤡', answer='McDonald''s', options_json='["Burger King","Wendy''s","KFC","McDonald''s"]', difficulty=1, active=1 WHERE id=37;
UPDATE public.quiz_questions SET category='Emoji', kind='emoji', prompt='🍎 💻 📱', answer='Apple', options_json='["Apple","Samsung","Nokia","Sony"]', difficulty=1, active=1 WHERE id=38;
UPDATE public.quiz_questions SET category='Emoji', kind='emoji', prompt='🚗 ⚡ 🔋 🚀', answer='Tesla', options_json='["Ford","Tesla","Toyota","BMW"]', difficulty=2, active=1 WHERE id=39;
UPDATE public.quiz_questions SET category='Emoji', kind='emoji', prompt='👟 ✅ 🏃', answer='Nike', options_json='["Adidas","Puma","Nike","Reebok"]', difficulty=1, active=1 WHERE id=40;
UPDATE public.quiz_questions SET category='Science', kind='mcq', prompt='Which is the largest planet in our solar system?', answer='Jupiter', options_json='["Saturn","Neptune","Uranus","Jupiter"]', difficulty=1, active=1 WHERE id=41;
UPDATE public.quiz_questions SET category='Music & Culture', kind='mcq', prompt='How many strings does a standard guitar have?', answer='6', options_json='["4","5","6","7"]', difficulty=1, active=1 WHERE id=42;
UPDATE public.quiz_questions SET category='Science', kind='mcq', prompt='Which element has the chemical symbol O?', answer='Oxygen', options_json='["Osmium","Oxygen","Gold","Iron"]', difficulty=1, active=1 WHERE id=43;
UPDATE public.quiz_questions SET category='Nigeria', kind='mcq', prompt='Which of these is NOT a Nigerian state?', answer='Mararaba', options_json='["Kebbi","Zamfara","Mararaba","Katsina"]', difficulty=3, active=1 WHERE id=44;
UPDATE public.quiz_questions SET category='Sport', kind='mcq', prompt='How many players are in a basketball team on the court?', answer='5', options_json='["4","5","6","7"]', difficulty=1, active=1 WHERE id=45;
UPDATE public.quiz_questions SET category='Africa', kind='mcq', prompt='Which is the longest river in Africa?', answer='Nile', options_json='["Congo","Niger","Zambezi","Nile"]', difficulty=1, active=1 WHERE id=46;
UPDATE public.quiz_questions SET category='Geography', kind='mcq', prompt='Which continent has the most sovereign countries?', answer='Africa', options_json='["Africa","Asia","Europe","South America"]', difficulty=2, active=1 WHERE id=47;
UPDATE public.quiz_questions SET category='Africa', kind='mcq', prompt='Which is the largest country in Africa by land area?', answer='Algeria', options_json='["Egypt","Algeria","Libya","Sudan"]', difficulty=2, active=1 WHERE id=48;
UPDATE public.quiz_questions SET category='Geography', kind='mcq', prompt='Which country spans the most time zones (including overseas territories)?', answer='France', options_json='["Russia","United States","France","China"]', difficulty=3, active=1 WHERE id=49;
UPDATE public.quiz_questions SET category='Nigeria', kind='mcq', prompt='Makurdi is the capital of which Nigerian state?', answer='Benue', options_json='["Kogi","Nasarawa","Enugu","Benue"]', difficulty=1, active=1 WHERE id=50;
UPDATE public.quiz_questions SET category='Nigeria', kind='mcq', prompt='Which Nigerian city sits at the confluence of the Benue and Niger rivers?', answer='Lokoja', options_json='["Lokoja","Makurdi","Idah","Onitsha"]', difficulty=2, active=1 WHERE id=51;
UPDATE public.quiz_questions SET category='Nigeria', kind='mcq', prompt='What currency is used in Nigeria?', answer='Naira', options_json='["Cedi","Naira","Shilling","Dalasi"]', difficulty=1, active=1 WHERE id=52;
UPDATE public.quiz_questions SET category='Nigeria', kind='mcq', prompt='Which Nigerian state is known as the Food Basket of the Nation?', answer='Benue', options_json='["Kaduna","Plateau","Benue","Ogun"]', difficulty=2, active=1 WHERE id=53;
UPDATE public.quiz_questions SET category='Science', kind='mcq', prompt='What gas do plants primarily absorb from the atmosphere for photosynthesis?', answer='Carbon dioxide', options_json='["Oxygen","Nitrogen","Hydrogen","Carbon dioxide"]', difficulty=1, active=1 WHERE id=54;
UPDATE public.quiz_questions SET category='Science', kind='mcq', prompt='Which force keeps planets in orbit and pulls objects toward Earth?', answer='Gravity', options_json='["Gravity","Magnetism","Friction","Inertia"]', difficulty=1, active=1 WHERE id=55;
UPDATE public.quiz_questions SET category='Science', kind='mcq', prompt='What is H2O more commonly known as?', answer='Water', options_json='["Salt","Water","Hydrogen","Oxygen"]', difficulty=1, active=1 WHERE id=56;
UPDATE public.quiz_questions SET category='Sport', kind='mcq', prompt='How many players are on a football (soccer) team on the field?', answer='11', options_json='["9","10","11","13"]', difficulty=1, active=1 WHERE id=57;
UPDATE public.quiz_questions SET category='Sport', kind='mcq', prompt='In which sport would you perform a slam dunk?', answer='Basketball', options_json='["Volleyball","Tennis","Boxing","Basketball"]', difficulty=1, active=1 WHERE id=58;
UPDATE public.quiz_questions SET category='Sport', kind='mcq', prompt='How often are the Summer Olympic Games normally held?', answer='Every 4 years', options_json='["Every 4 years","Every 2 years","Every 3 years","Every 5 years"]', difficulty=1, active=1 WHERE id=59;
UPDATE public.quiz_questions SET category='Sport', kind='mcq', prompt='In tennis, what is a score of zero called?', answer='Love', options_json='["Zero","Love","Deuce","Fault"]', difficulty=2, active=1 WHERE id=60;
UPDATE public.quiz_questions SET category='Tech & Gaming', kind='mcq', prompt='How many bits are in a byte?', answer='8', options_json='["4","16","8","32"]', difficulty=1, active=1 WHERE id=61;
UPDATE public.quiz_questions SET category='Tech & Gaming', kind='mcq', prompt='Which company makes the PlayStation console?', answer='Sony', options_json='["Microsoft","Nintendo","Sega","Sony"]', difficulty=1, active=1 WHERE id=62;
UPDATE public.quiz_questions SET category='Tech & Gaming', kind='mcq', prompt='What does ''WWW'' stand for in web addresses?', answer='World Wide Web', options_json='["World Wide Web","Web World Wide","Wide World Web","World Web Wide"]', difficulty=1, active=1 WHERE id=63;
UPDATE public.quiz_questions SET category='Food', kind='mcq', prompt='What is the main ingredient in traditional hummus?', answer='Chickpeas', options_json='["Lentils","Chickpeas","Black beans","Rice"]', difficulty=2, active=1 WHERE id=64;
UPDATE public.quiz_questions SET category='Music & Culture', kind='mcq', prompt='Which standard acoustic keyboard instrument has 88 keys?', answer='Piano', options_json='["Organ","Harpsichord","Piano","Accordion"]', difficulty=1, active=1 WHERE id=65;
UPDATE public.quiz_questions SET category='Maths & Logic', kind='mcq', prompt='What is 15% of 200?', answer='30', options_json='["20","25","35","30"]', difficulty=2, active=1 WHERE id=66;
UPDATE public.quiz_questions SET category='Maths & Logic', kind='mcq', prompt='The three interior angles of a triangle add up to how many degrees?', answer='180', options_json='["180","90","270","360"]', difficulty=1, active=1 WHERE id=67;
UPDATE public.quiz_questions SET category='Nature', kind='mcq', prompt='What do you call a baby frog?', answer='Tadpole', options_json='["Froglet","Tadpole","Newt","Larva"]', difficulty=1, active=1 WHERE id=68;

-- Insert 213 new unique 4-option questions (idempotent via normalized prompt guard).
INSERT INTO public.quiz_questions (category, kind, prompt, answer, options_json, difficulty, active)
SELECT v.category, v.kind, v.prompt, v.answer, v.options_json, v.difficulty, 1
FROM (VALUES
  ('Nigeria', 'mcq', 'Which city served as Nigeria''s capital before Abuja?', 'Lagos', '["Ibadan","Lagos","Kaduna","Enugu"]', 1),
  ('Nigeria', 'mcq', 'In which year did Abuja officially become Nigeria''s capital?', '1991', '["1979","1985","1991","1999"]', 2),
  ('Nigeria', 'mcq', 'What are the colors of the Nigerian national flag?', 'Green and White', '["Green, White and Black","Green and Gold","White and Blue","Green and White"]', 1),
  ('Nigeria', 'mcq', 'Enugu State is popularly called the _____ State.', 'Coal City', '["Coal City","Sunshine","Emerald","Treasure Base"]', 2),
  ('Nigeria', 'mcq', 'Which is the largest state in Nigeria by land area?', 'Niger State', '["Borno State","Niger State","Taraba State","Kaduna State"]', 2),
  ('Nigeria', 'mcq', 'What is the capital of Rivers State?', 'Port Harcourt', '["Warri","Calabar","Port Harcourt","Yenagoa"]', 1),
  ('Nigeria', 'mcq', 'What is the capital of Cross River State?', 'Calabar', '["Uyo","Asaba","Owerri","Calabar"]', 1),
  ('Nigeria', 'mcq', 'Which famous monolith rock sits just outside Abuja in Niger State?', 'Zuma Rock', '["Zuma Rock","Olumo Rock","Aso Rock","Idanre Hills"]', 2),
  ('Nigeria', 'mcq', 'In which Nigerian state is Olumo Rock located?', 'Ogun', '["Oyo","Ogun","Ondo","Osun"]', 2),
  ('Nigeria', 'mcq', 'Who was Nigeria''s first Nobel Prize laureate?', 'Wole Soyinka', '["Chinua Achebe","Ben Okri","Wole Soyinka","Ngozi Okonjo-Iweala"]', 1),
  ('Nigeria', 'mcq', 'Which iconic Nigerian river flows through Makurdi?', 'River Benue', '["River Kaduna","River Cross","River Ogun","River Benue"]', 1),
  ('Nigeria', 'mcq', 'What is the nickname of Nigeria''s senior men''s national football team?', 'Super Eagles', '["Super Eagles","Green Falcons","Black Stars","Golden Lions"]', 1),
  ('Nigeria', 'mcq', 'Which Nigerian state is nicknamed ''Centre of Excellence''?', 'Lagos', '["Abuja","Lagos","Anambra","Kano"]', 1),
  ('Nigeria', 'mcq', 'How many geopolitical zones does Nigeria have?', '6', '["4","5","6","8"]', 1),
  ('Nigeria', 'mcq', 'What is the capital of Plateau State?', 'Jos', '["Bauchi","Gombe","Lafia","Jos"]', 1),
  ('Nigeria', 'mcq', 'What is the highest mountain peak in Nigeria?', 'Chappal Waddi', '["Chappal Waddi","Shere Hills","Mambilla Peak","Obudu Ridge"]', 3),
  ('Africa', 'mcq', 'What is the capital of Ethiopia?', 'Addis Ababa', '["Asmara","Addis Ababa","Khartoum","Djibouti"]', 1),
  ('Africa', 'mcq', 'What is the capital of Egypt?', 'Cairo', '["Alexandria","Luxor","Cairo","Giza"]', 1),
  ('Africa', 'mcq', 'What is the capital of Morocco?', 'Rabat', '["Casablanca","Marrakesh","Fez","Rabat"]', 2),
  ('Africa', 'mcq', 'Which African country is the smallest by land area?', 'Seychelles', '["Seychelles","Gambia","Mauritius","Cabo Verde"]', 3),
  ('Africa', 'mcq', 'Which island nation lies off the southeastern coast of Africa?', 'Madagascar', '["Comoros","Madagascar","Zanzibar","Sri Lanka"]', 1),
  ('Africa', 'mcq', 'Where is the African Union (AU) headquarters located?', 'Addis Ababa', '["Nairobi","Johannesburg","Addis Ababa","Cairo"]', 2),
  ('Africa', 'mcq', 'Which desert covers much of Botswana and parts of Namibia and South Africa?', 'Kalahari', '["Namib","Atacama","Thar","Kalahari"]', 2),
  ('Africa', 'mcq', 'What is the capital of Senegal?', 'Dakar', '["Dakar","Bamako","Abidjan","Conakry"]', 1),
  ('Africa', 'mcq', 'Which African country has three official capital cities?', 'South Africa', '["Nigeria","South Africa","Tanzania","Cameroon"]', 2),
  ('Africa', 'mcq', 'Victoria Falls lies on the border between Zambia and which country?', 'Zimbabwe', '["Mozambique","Botswana","Zimbabwe","Malawi"]', 2),
  ('Africa', 'mcq', 'What is the official capital of Tanzania?', 'Dodoma', '["Dar es Salaam","Arusha","Zanzibar City","Dodoma"]', 3),
  ('Africa', 'mcq', 'Which country shares the western border of Nigeria?', 'Benin', '["Benin","Cameroon","Niger","Ghana"]', 2),
  ('Africa', 'mcq', 'What is the capital of Rwanda?', 'Kigali', '["Bujumbura","Kigali","Kampala","Juba"]', 1),
  ('Africa', 'mcq', 'Which African nation is nicknamed the ''Rainbow Nation''?', 'South Africa', '["Kenya","Ghana","South Africa","Namibia"]', 1),
  ('Africa', 'mcq', 'Which river creates the giant Boyoma Falls and drains Central Africa?', 'Congo River', '["Zambezi River","Limpopo River","Orange River","Congo River"]', 2),
  ('Africa', 'mcq', 'What currency is used in Ghana?', 'Cedi', '["Cedi","Rand","Birr","Kwacha"]', 1),
  ('Africa', 'mcq', 'Which North African country was home to ancient Carthage?', 'Tunisia', '["Libya","Tunisia","Algeria","Morocco"]', 3),
  ('Geography', 'mcq', 'What is the capital of Australia?', 'Canberra', '["Sydney","Melbourne","Canberra","Brisbane"]', 2),
  ('Geography', 'mcq', 'What is the capital of Canada?', 'Ottawa', '["Toronto","Vancouver","Montreal","Ottawa"]', 1),
  ('Geography', 'mcq', 'Which mountain range separates Europe from Asia?', 'Ural Mountains', '["Ural Mountains","Alps","Andes","Carpathians"]', 2),
  ('Geography', 'mcq', 'What is the smallest independent country in the world?', 'Vatican City', '["Monaco","Vatican City","San Marino","Malta"]', 1),
  ('Geography', 'mcq', 'Which South American river has the largest water volume on Earth?', 'Amazon', '["Paraná","Orinoco","Amazon","São Francisco"]', 1),
  ('Geography', 'mcq', 'What is the capital of Brazil?', 'Brasília', '["Rio de Janeiro","São Paulo","Salvador","Brasília"]', 2),
  ('Geography', 'mcq', 'Which strait separates Europe (Spain) from Africa (Morocco)?', 'Strait of Gibraltar', '["Strait of Gibraltar","Strait of Hormuz","Bosphorus","Bering Strait"]', 2),
  ('Geography', 'mcq', 'Which country is known as the Land of Fire and Ice?', 'Iceland', '["Norway","Iceland","New Zealand","Chile"]', 2),
  ('Geography', 'mcq', 'What is the deepest known point in Earth''s oceans?', 'Mariana Trench', '["Tonga Trench","Puerto Rico Trench","Mariana Trench","Java Trench"]', 2),
  ('Geography', 'mcq', 'What is the capital of South Korea?', 'Seoul', '["Busan","Incheon","Daegu","Seoul"]', 1),
  ('Geography', 'mcq', 'Which city straddles both Europe and Asia across the Bosphorus?', 'Istanbul', '["Istanbul","Athens","Sofia","Baku"]', 2),
  ('Geography', 'mcq', 'What is the largest island in the world (excluding continents)?', 'Greenland', '["Borneo","Greenland","New Guinea","Madagascar"]', 1),
  ('Geography', 'mcq', 'In which country is Mount Everest''s southern base camp located?', 'Nepal', '["Bhutan","India","Nepal","Pakistan"]', 1),
  ('Geography', 'mcq', 'Which U.S. state is the largest by area?', 'Alaska', '["Texas","California","Montana","Alaska"]', 1),
  ('Geography', 'mcq', 'What is the capital of Switzerland?', 'Bern', '["Bern","Zurich","Geneva","Basel"]', 3),
  ('Geography', 'mcq', 'Which sea has no coastline and is bordered entirely by ocean currents?', 'Sargasso Sea', '["Adriatic Sea","Sargasso Sea","Caspian Sea","Aegean Sea"]', 3),
  ('Geography', 'mcq', 'What is the longest mountain range on land?', 'Andes', '["Himalayas","Rockies","Andes","Alps"]', 2),
  ('Geography', 'mcq', 'What is the capital of Turkey?', 'Ankara', '["Istanbul","Izmir","Antalya","Ankara"]', 2),
  ('Science', 'mcq', 'What is the chemical symbol for sodium?', 'Na', '["Na","So","Sd","Sn"]', 2),
  ('Science', 'mcq', 'Which gas makes up about 78% of Earth''s atmosphere?', 'Nitrogen', '["Oxygen","Nitrogen","Carbon dioxide","Argon"]', 2),
  ('Science', 'mcq', 'What is the powerhouse organelle of a eukaryotic cell?', 'Mitochondrion', '["Ribosome","Nucleus","Mitochondrion","Golgi body"]', 1),
  ('Science', 'mcq', 'At standard atmospheric pressure, at what Celsius temperature does water boil?', '100°C', '["80°C","90°C","110°C","100°C"]', 1),
  ('Science', 'mcq', 'Which planet in our solar system is closest to the Sun?', 'Mercury', '["Mercury","Venus","Mars","Earth"]', 1),
  ('Science', 'mcq', 'What is the hardest naturally occurring mineral on Earth?', 'Diamond', '["Quartz","Diamond","Topaz","Corundum"]', 1),
  ('Science', 'mcq', 'How many hearts does an octopus have?', '3', '["1","2","3","4"]', 2),
  ('Science', 'mcq', 'Which blood type is commonly called the universal red-cell donor?', 'O negative', '["AB positive","A negative","B positive","O negative"]', 2),
  ('Science', 'mcq', 'What unit is used to measure electrical resistance?', 'Ohm', '["Ohm","Volt","Watt","Ampere"]', 2),
  ('Science', 'mcq', 'Which vitamin is primarily produced when human skin is exposed to sunlight?', 'Vitamin D', '["Vitamin A","Vitamin D","Vitamin C","Vitamin K"]', 1),
  ('Science', 'mcq', 'What subatomic particle carries a negative electrical charge?', 'Electron', '["Proton","Neutron","Electron","Photon"]', 1),
  ('Science', 'mcq', 'Which planet rotates on its side at an axial tilt of about 98 degrees?', 'Uranus', '["Neptune","Saturn","Jupiter","Uranus"]', 3),
  ('Science', 'mcq', 'What is the chemical symbol for iron?', 'Fe', '["Fe","Ir","In","Fr"]', 1),
  ('Science', 'mcq', 'Approximately how fast does light travel in a vacuum?', '300,000 km/s', '["30,000 km/s","300,000 km/s","3,000 km/s","3,000,000 km/s"]', 2),
  ('Science', 'mcq', 'Which human organ filters waste from the blood to produce urine?', 'Kidney', '["Liver","Spleen","Kidney","Pancreas"]', 1),
  ('Science', 'mcq', 'What metal is liquid at standard room temperature?', 'Mercury', '["Gallium","Lead","Zinc","Mercury"]', 1),
  ('Science', 'mcq', 'Who proposed the theory of general relativity?', 'Albert Einstein', '["Albert Einstein","Isaac Newton","Niels Bohr","Nikola Tesla"]', 1),
  ('Sport', 'mcq', 'Which country won the 2022 FIFA World Cup in Qatar?', 'Argentina', '["France","Argentina","Brazil","Morocco"]', 1),
  ('Sport', 'mcq', 'Which country has won the most Africa Cup of Nations (AFCON) titles?', 'Egypt', '["Cameroon","Ghana","Egypt","Nigeria"]', 2),
  ('Sport', 'mcq', 'How many AFCON titles has Nigeria''s Super Eagles won?', '3', '["1","2","4","3"]', 2),
  ('Sport', 'mcq', 'Which club has won the most UEFA Champions League titles?', 'Real Madrid', '["Real Madrid","AC Milan","Bayern Munich","Liverpool"]', 1),
  ('Sport', 'mcq', 'How many rings appear on the Olympic flag?', '5', '["4","5","6","7"]', 1),
  ('Sport', 'mcq', 'In which sport is the Wimbledon championship played?', 'Tennis', '["Golf","Cricket","Tennis","Badminton"]', 1),
  ('Sport', 'mcq', 'Who holds the men''s 100m sprint world record of 9.58 seconds?', 'Usain Bolt', '["Tyson Gay","Yohan Blake","Carl Lewis","Usain Bolt"]', 1),
  ('Sport', 'mcq', 'In chess, which piece can jump over other pieces?', 'Knight', '["Knight","Bishop","Rook","Queen"]', 1),
  ('Sport', 'mcq', 'How many points is a shot made from behind the arc worth in basketball?', '3', '["2","3","4","5"]', 1),
  ('Sport', 'mcq', 'Which Nigerian forward won the 2023 CAF Men''s Player of the Year award?', 'Victor Osimhen', '["Ademola Lookman","Samuel Chukwueze","Victor Osimhen","Alex Iwobi"]', 2),
  ('Sport', 'mcq', 'Which Nigerian forward won the 2024 CAF Men''s Player of the Year award?', 'Ademola Lookman', '["Victor Osimhen","Victor Boniface","Kelechi Iheanacho","Ademola Lookman"]', 2),
  ('Sport', 'mcq', 'In snooker and 8-ball pool, what color is the cue ball?', 'White', '["White","Black","Yellow","Red"]', 1),
  ('Sport', 'mcq', 'How many holes are played in a standard full round of golf?', '18', '["9","18","12","24"]', 1),
  ('Sport', 'mcq', 'Which country hosted and won the 2023 AFCON tournament (played in early 2024)?', 'Ivory Coast', '["Nigeria","Senegal","Ivory Coast","Cameroon"]', 2),
  ('Sport', 'mcq', 'What distance is a standard Olympic marathon (approximately)?', '42.2 km', '["21.1 km","35.0 km","50.0 km","42.2 km"]', 2),
  ('Sport', 'mcq', 'In boxing, what does ''KO'' stand for?', 'Knockout', '["Knockout","Kickoff","Keep Out","Key Option"]', 1),
  ('Sport', 'mcq', 'Which Nigerian sprinter broke the women''s 100m hurdles world record (12.12s) in 2022?', 'Tobi Amusan', '["Blessing Okagbare","Tobi Amusan","Ese Brume","Mary Onyali"]', 2),
  ('History', 'mcq', 'In which year did World War II end?', '1945', '["1939","1942","1945","1950"]', 1),
  ('History', 'mcq', 'Who became South Africa''s first Black president in 1994?', 'Nelson Mandela', '["Desmond Tutu","Thabo Mbeki","Oliver Tambo","Nelson Mandela"]', 1),
  ('History', 'mcq', 'In which year did humans first land on the Moon?', '1969', '["1969","1961","1965","1972"]', 1),
  ('History', 'mcq', 'Which ancient West African empire was ruled by Mansa Musa?', 'Mali Empire', '["Songhai Empire","Mali Empire","Ghana Empire","Benin Empire"]', 2),
  ('History', 'mcq', 'Which Nigerian kingdom was famed for casting the Benin Bronzes?', 'Kingdom of Benin', '["Oyo Empire","Kanem-Bornu","Kingdom of Benin","Sokoto Caliphate"]', 2),
  ('History', 'mcq', 'In which year did Ghana become the first sub-Saharan African colony to gain independence?', '1957', '["1952","1955","1960","1957"]', 2),
  ('History', 'mcq', 'Which ancient civilization built the pyramids of Giza?', 'Ancient Egypt', '["Ancient Egypt","Mesopotamia","Roman Empire","Ancient Greece"]', 1),
  ('History', 'mcq', 'Who was Nigeria''s first Prime Minister?', 'Abubakar Tafawa Balewa', '["Nnamdi Azikiwe","Abubakar Tafawa Balewa","Obafemi Awolowo","Ahmadu Bello"]', 2),
  ('History', 'mcq', 'In which year did Nigeria become a republic?', '1963', '["1960","1961","1963","1967"]', 2),
  ('History', 'mcq', 'Which wall dividing a European capital fell in November 1989?', 'Berlin Wall', '["Hadrian''s Wall","Great Wall","Western Wall","Berlin Wall"]', 1),
  ('History', 'mcq', 'Who invented the movable-type printing press in Europe around 1440?', 'Johannes Gutenberg', '["Johannes Gutenberg","Leonardo da Vinci","Galileo Galilei","Isaac Newton"]', 2),
  ('History', 'mcq', 'Which ship sank on its maiden voyage in April 1912?', 'Titanic', '["Lusitania","Titanic","Britannic","Queen Mary"]', 1),
  ('History', 'mcq', 'Who was the first female warrior queen commonly associated with ancient Zazzau (Zaria)?', 'Queen Amina', '["Queen Moremi","Queen Idia","Queen Amina","Nana Asma''u"]', 2),
  ('History', 'mcq', 'Which trade city in Mali became a legendary center of Islamic scholarship?', 'Timbuktu', '["Gao","Kano","Djenné","Timbuktu"]', 2),
  ('History', 'mcq', 'In which year did the United Nations (UN) formally come into existence?', '1945', '["1945","1919","1938","1954"]', 2),
  ('History', 'mcq', 'Which ancient culture in central Nigeria is famous for terracotta sculptures dating back over 2,000 years?', 'Nok culture', '["Ifẹ culture","Nok culture","Igbo-Ukwu culture","Aksum culture"]', 3),
  ('History', 'mcq', 'Who was the first President of Nigeria (1963–1966)?', 'Nnamdi Azikiwe', '["Yakubu Gowon","Olusegun Obasanjo","Nnamdi Azikiwe","Shehu Shagari"]', 2),
  ('History', 'mcq', 'What year did World War I begin?', '1914', '["1908","1911","1918","1914"]', 2),
  ('History', 'mcq', 'Which famous Egyptian queen was the last active ruler of the Ptolemaic Kingdom?', 'Cleopatra', '["Cleopatra","Nefertiti","Hatshepsut","Tiye"]', 1),
  ('History', 'mcq', 'Who discovered penicillin in 1928?', 'Alexander Fleming', '["Louis Pasteur","Alexander Fleming","Marie Curie","Edward Jenner"]', 2),
  ('Tech & Gaming', 'mcq', 'What does ''CPU'' stand for in computing?', 'Central Processing Unit', '["Core Program Utility","Computer Power Unit","Central Processing Unit","Control Panel Unit"]', 1),
  ('Tech & Gaming', 'mcq', 'Which sandbox video game is built entirely around mining and placing blocks?', 'Minecraft', '["Roblox","Terraria","Fortnite","Minecraft"]', 1),
  ('Tech & Gaming', 'mcq', 'What does ''HTML'' stand for?', 'HyperText Markup Language', '["HyperText Markup Language","High Transfer Machine Language","Hyperlink Tool Management Language","Host Text Mode Language"]', 1),
  ('Tech & Gaming', 'mcq', 'Which company created the Android mobile operating system before Google bought it?', 'Android Inc.', '["Nokia","Android Inc.","HTC","BlackBerry"]', 3),
  ('Tech & Gaming', 'mcq', 'In gaming, what does ''FPS'' most commonly stand for alongside ''frames per second''?', 'First-Person Shooter', '["Fast Play System","Full Player Score","First-Person Shooter","Free Play Session"]', 1),
  ('Tech & Gaming', 'mcq', 'Which company developed the Nintendo Switch?', 'Nintendo', '["Sega","Sony","Valve","Nintendo"]', 1),
  ('Tech & Gaming', 'mcq', 'What HTTP status code means ''Page Not Found''?', '404', '["404","200","301","500"]', 1),
  ('Tech & Gaming', 'mcq', 'Which programming language runs natively inside every modern web browser?', 'JavaScript', '["Python","JavaScript","C++","Ruby"]', 1),
  ('Tech & Gaming', 'mcq', 'Who co-founded Microsoft alongside Paul Allen?', 'Bill Gates', '["Steve Jobs","Larry Page","Bill Gates","Mark Zuckerberg"]', 1),
  ('Tech & Gaming', 'mcq', 'In esports, what does ''GG'' typed after a match mean?', 'Good Game', '["Great Goal","Game Gone","Go Get","Good Game"]', 1),
  ('Tech & Gaming', 'mcq', 'Which Finnish tech company made the legendary indestructible 3310 phone?', 'Nokia', '["Nokia","Ericsson","Motorola","Siemens"]', 1),
  ('Tech & Gaming', 'mcq', 'What does ''RAM'' stand for?', 'Random Access Memory', '["Read Always Module","Random Access Memory","Rapid Array Machine","Remote Application Memory"]', 1),
  ('Tech & Gaming', 'mcq', 'Which battle-royale game popularised the ''Victory Royale'' slogan?', 'Fortnite', '["PUBG","Apex Legends","Fortnite","Free Fire"]', 1),
  ('Tech & Gaming', 'mcq', 'What does ''URL'' stand for?', 'Uniform Resource Locator', '["Universal Routing Link","Unified Record List","User Reference Line","Uniform Resource Locator"]', 2),
  ('Tech & Gaming', 'mcq', 'Which studio develops the Grand Theft Auto (GTA) series?', 'Rockstar Games', '["Rockstar Games","Ubisoft","Electronic Arts","Activision"]', 1),
  ('Tech & Gaming', 'mcq', 'How many kilobytes (in standard binary computing) equal 1 megabyte (MiB)?', '1024', '["512","1024","2048","1048"]', 2),
  ('Tech & Gaming', 'mcq', 'What does ''SSD'' stand for in computer storage?', 'Solid State Drive', '["Super Speed Disk","System Storage Device","Solid State Drive","Serial Sector Drive"]', 1),
  ('Tech & Gaming', 'mcq', 'Which version-control system was created by Linus Torvalds in 2005?', 'Git', '["Subversion","Mercurial","Perforce","Git"]', 2),
  ('Tech & Gaming', 'mcq', 'In Minecraft, what material is needed to mine Obsidian blocks?', 'Diamond or Netherite pickaxe', '["Diamond or Netherite pickaxe","Iron pickaxe","Gold pickaxe","Stone pickaxe"]', 2),
  ('Music & Culture', 'mcq', 'Which Nigerian pioneer is widely credited with creating the Afrobeat genre?', 'Fela Kuti', '["King Sunny Adé","Fela Kuti","Ebenezer Obey","Lagbaja"]', 1),
  ('Music & Culture', 'mcq', 'Which Nigerian star won the 2021 Grammy for Best Global Music Album with ''Twice as Tall''?', 'Burna Boy', '["Wizkid","Davido","Burna Boy","Rema"]', 1),
  ('Music & Culture', 'mcq', 'Who wrote the classic novel ''Things Fall Apart''?', 'Chinua Achebe', '["Wole Soyinka","Chimamanda Ngozi Adichie","Buchi Emecheta","Chinua Achebe"]', 1),
  ('Music & Culture', 'mcq', 'What is the nickname of Nigeria''s film industry?', 'Nollywood', '["Nollywood","Afrowood","Lagowood","Ghollywood"]', 1),
  ('Music & Culture', 'mcq', 'Which Nigerian singer released the global hit single ''Calm Down''?', 'Rema', '["Omah Lay","Rema","Fireboy DML","Asake"]', 1),
  ('Music & Culture', 'mcq', 'Who painted the ''Mona Lisa''?', 'Leonardo da Vinci', '["Michelangelo","Pablo Picasso","Leonardo da Vinci","Vincent van Gogh"]', 1),
  ('Music & Culture', 'mcq', 'Which famous British playwright wrote ''Romeo and Juliet''?', 'William Shakespeare', '["Charles Dickens","Christopher Marlowe","Jane Austen","William Shakespeare"]', 1),
  ('Music & Culture', 'mcq', 'Which music genre originated in Jamaica in the late 1960s and was championed by Bob Marley?', 'Reggae', '["Reggae","Soca","Jazz","Highlife"]', 1),
  ('Music & Culture', 'mcq', 'Who is the author of ''Half of a Yellow Sun'' and ''Americanah''?', 'Chimamanda Ngozi Adichie', '["Sefi Atta","Chimamanda Ngozi Adichie","Lola Shoneyin","Nnedi Okorafor"]', 1),
  ('Music & Culture', 'mcq', 'Which artist is famously known as the ''King of Pop''?', 'Michael Jackson', '["Prince","Elvis Presley","Michael Jackson","Stevie Wonder"]', 1),
  ('Music & Culture', 'mcq', 'What is the name of the Yoruba hourglass pressure drum that mimics human speech?', 'Talking drum (Gángan)', '["Djembe","Bata","Cajón","Talking drum (Gángan)"]', 2),
  ('Music & Culture', 'mcq', 'Which Marvel superhero hails from the fictional African nation of Wakanda?', 'Black Panther', '["Black Panther","Storm","Falcon","Luke Cage"]', 1),
  ('Music & Culture', 'mcq', 'Which K-pop group released the chart-topping track ''Dynamite''?', 'BTS', '["BLACKPINK","BTS","EXO","Stray Kids"]', 1),
  ('Music & Culture', 'mcq', 'Which Nigerian artist released the hit 2020 album ''Made in Lagos''?', 'Wizkid', '["Davido","Burna Boy","Wizkid","Olamide"]', 1),
  ('Music & Culture', 'mcq', 'In music notation, what does the tempo marking ''Allegro'' mean?', 'Fast and lively', '["Very slow","Softly","Gradually slower","Fast and lively"]', 3),
  ('Music & Culture', 'mcq', 'Which animated Disney film features the song ''Circle of Life''?', 'The Lion King', '["The Lion King","Aladdin","Moana","Tarzan"]', 1),
  ('Music & Culture', 'mcq', 'Which Nigerian singer won the 2025 Grammy for Best African Music Performance with ''Love Me JeJe''?', 'Tems', '["Ayra Starr","Tems","Tiwa Savage","Yemi Alade"]', 2),
  ('Music & Culture', 'mcq', 'How many lines make up a standard musical staff?', '5', '["4","6","5","7"]', 2),
  ('Music & Culture', 'mcq', 'Which Japanese animation studio created ''Spirited Away''?', 'Studio Ghibli', '["Toei Animation","MAPPA","Madhouse","Studio Ghibli"]', 2),
  ('Music & Culture', 'mcq', 'What awards ceremony presents golden statuettes known as Oscars?', 'The Academy Awards', '["The Academy Awards","The Emmy Awards","The Tony Awards","The Golden Globes"]', 1),
  ('Food', 'mcq', 'What is the key seed ingredient used to make traditional Nigerian Egusi soup?', 'Melon seeds', '["Sesame seeds","Melon seeds","Pumpkin leaves","Groundnuts"]', 1),
  ('Food', 'mcq', 'Which root vegetable is pounded to make traditional pounded yam?', 'Yam', '["Cassava","Cocoyam","Yam","Sweet potato"]', 1),
  ('Food', 'mcq', 'What is Nigerian ''garri'' primarily made from?', 'Cassava', '["Maize","Millet","Sorghum","Cassava"]', 1),
  ('Food', 'mcq', 'Which popular spiced Nigerian street food consists of grilled skewered beef?', 'Suya', '["Suya","Asun","Kilishi","Peppersoup"]', 1),
  ('Food', 'mcq', 'What grain is the base of Jollof rice?', 'Rice', '["Couscous","Rice","Fonio","Barley"]', 1),
  ('Food', 'mcq', 'Which fruit is the primary ingredient in guacamole?', 'Avocado', '["Kiwi","Cucumber","Avocado","Lime"]', 1),
  ('Food', 'mcq', 'Which country is the birthplace of traditional pizza Margherita?', 'Italy', '["France","Greece","Spain","Italy"]', 1),
  ('Food', 'mcq', 'What bean product is steamed in leaves or foil to make Nigerian Moi Moi?', 'Black-eyed peas (beans)', '["Black-eyed peas (beans)","Soybeans","Kidney beans","Lentils"]', 1),
  ('Food', 'mcq', 'Which spice gives yellow curry powder its bright golden color?', 'Turmeric', '["Cumin","Turmeric","Paprika","Cardamom"]', 2),
  ('Food', 'mcq', 'What type of food is traditional Japanese ''ramen''?', 'Noodle soup', '["Grilled skewers","Fermented soybeans","Noodle soup","Rice balls"]', 1),
  ('Food', 'mcq', 'Chocolate is made from roasted seeds of which tree?', 'Cacao', '["Coffee","Kola","Carob","Cacao"]', 1),
  ('Food', 'mcq', 'Which Nigerian soup uses bush mango seeds for its signature thick draw texture?', 'Ogbono', '["Ogbono","Efo Riro","Afang","Banga"]', 2),
  ('Food', 'mcq', 'Which cheese is traditionally used on classic Neapolitan pizza?', 'Mozzarella', '["Cheddar","Mozzarella","Gouda","Brie"]', 1),
  ('Food', 'mcq', 'Which beverage is produced by roasting and brewing beans from Coffea plants?', 'Coffee', '["Tea","Cocoa","Coffee","Matcha"]', 1),
  ('Food', 'mcq', 'What is the popular Nigerian hibiscus iced drink called?', 'Zobo', '["Kunu","Fura","Palm wine","Zobo"]', 1),
  ('Food', 'mcq', 'Which flatbread is traditionally eaten with Ethiopian stews (wats)?', 'Injera', '["Injera","Naan","Pita","Chapati"]', 2),
  ('Food', 'mcq', 'Which citrus fruit is naturally the sweetest among lemon, lime, grapefruit, and tangerine?', 'Tangerine', '["Lemon","Tangerine","Lime","Grapefruit"]', 1),
  ('Food', 'mcq', 'What does the culinary term ''al dente'' refer to when cooking pasta?', 'Firm to the bite', '["Overcooked and soft","Served cold","Firm to the bite","Baked in sauce"]', 2),
  ('Food', 'mcq', 'Which famous fried bean cake is a staple Nigerian breakfast alongside pap (akamu)?', 'Akara', '["Puff-puff","Chin-chin","Buns","Akara"]', 1),
  ('Maths & Logic', 'mcq', 'What is 12 × 13?', '156', '["156","144","152","168"]', 1),
  ('Maths & Logic', 'mcq', 'What is the next number in the Fibonacci sequence: 1, 1, 2, 3, 5, 8, 13, ...?', '21', '["19","21","20","24"]', 1),
  ('Maths & Logic', 'mcq', 'What is 25% of 80?', '20', '["16","18","20","25"]', 1),
  ('Maths & Logic', 'mcq', 'How many sides does a regular hexagon have?', '6', '["5","7","8","6"]', 1),
  ('Maths & Logic', 'mcq', 'What is the value of 2 to the power of 6 (2⁶)?', '64', '["64","32","48","128"]', 2),
  ('Maths & Logic', 'mcq', 'What is the perimeter of a square whose area is 49 cm²?', '28 cm', '["21 cm","28 cm","14 cm","49 cm"]', 2),
  ('Maths & Logic', 'mcq', 'If a train travels at 90 km/h, how far does it go in 40 minutes?', '60 km', '["45 km","50 km","60 km","75 km"]', 2),
  ('Maths & Logic', 'mcq', 'Which of these numbers is a prime number?', '29', '["21","27","33","29"]', 2),
  ('Maths & Logic', 'mcq', 'What is 360 divided by 15?', '24', '["24","22","25","28"]', 2),
  ('Maths & Logic', 'mcq', 'Solve for x: 3x + 7 = 22', '5', '["4","5","6","7"]', 1),
  ('Maths & Logic', 'mcq', 'What is 7² + 3²?', '58', '["49","52","58","64"]', 2),
  ('Maths & Logic', 'mcq', 'What is the sum of interior angles of a quadrilateral?', '360°', '["180°","270°","540°","360°"]', 1),
  ('Maths & Logic', 'mcq', 'Which fraction is equal to 0.375?', '3/8', '["3/8","3/7","2/5","5/12"]', 3),
  ('Maths & Logic', 'mcq', 'How many zeros are in one billion (short scale)?', '9', '["6","9","10","12"]', 1),
  ('Maths & Logic', 'mcq', 'If 5 machines make 5 widgets in 5 minutes, how long do 100 machines take to make 100 widgets?', '5 minutes', '["1 minute","20 minutes","5 minutes","100 minutes"]', 3),
  ('Nature', 'mcq', 'What is the fastest land animal on Earth?', 'Cheetah', '["Lion","Pronghorn","Greyhound","Cheetah"]', 1),
  ('Nature', 'mcq', 'What is the largest animal ever known to have lived on Earth?', 'Blue whale', '["Blue whale","African elephant","Tyrannosaurus rex","Whale shark"]', 1),
  ('Nature', 'mcq', 'Which bird is famous for being the largest and fastest-running flightless bird?', 'Ostrich', '["Emu","Ostrich","Cassowary","Penguin"]', 1),
  ('Nature', 'mcq', 'What is a group of lions called?', 'A pride', '["A pack","A herd","A pride","A troop"]', 1),
  ('Nature', 'mcq', 'Which mammals are capable of true sustained flight?', 'Bats', '["Flying squirrels","Sugar gliders","Colugos","Bats"]', 1),
  ('Nature', 'mcq', 'What color is the blood inside a horseshoe crab?', 'Blue', '["Blue","Red","Green","Clear"]', 3),
  ('Nature', 'mcq', 'Which tree produces acorns?', 'Oak', '["Pine","Oak","Maple","Birch"]', 1),
  ('Nature', 'mcq', 'How many legs does a spider have?', '8', '["6","10","8","12"]', 1),
  ('Nature', 'mcq', 'Which animal is the tallest living terrestrial species?', 'Giraffe', '["African elephant","Camel","Moose","Giraffe"]', 1),
  ('Nature', 'mcq', 'What type of cloud typically produces thunderstorms and lightning?', 'Cumulonimbus', '["Cumulonimbus","Cirrus","Stratus","Altostratus"]', 3),
  ('Nature', 'mcq', 'Which plant is famous for snapping shut to trap insects?', 'Venus flytrap', '["Aloe vera","Venus flytrap","Orchid","Cactus"]', 1),
  ('Nature', 'mcq', 'Which African primate is humans'' closest living genetic relative alongside bonobos?', 'Chimpanzee', '["Gorilla","Baboon","Chimpanzee","Mandrill"]', 2),
  ('Nature', 'mcq', 'What is the world''s largest tropical rainforest?', 'Amazon Rainforest', '["Congo Rainforest","Daintree Rainforest","Valdivian Rainforest","Amazon Rainforest"]', 1),
  ('Nature', 'mcq', 'Which slow-moving reptile is famous for changing skin color to signal or blend in?', 'Chameleon', '["Chameleon","Iguana","Gecko","Komodo dragon"]', 1),
  ('Nature', 'mcq', 'Which famous scale was developed to measure earthquake magnitude?', 'Richter scale', '["Beaufort scale","Richter scale","Kelvin scale","Mohs scale"]', 1),
  ('Nature', 'mcq', 'Which sea creature can regrow a lost arm?', 'Starfish', '["Dolphin","Seal","Starfish","Tuna"]', 1),
  ('Nature', 'mcq', 'What sweet liquid do bees collect from flowers to make honey?', 'Nectar', '["Pollen","Sap","Dew","Nectar"]', 1),
  ('Nature', 'mcq', 'Which big cat cannot roar and instead purrs or chirps?', 'Cheetah', '["Cheetah","Lion","Tiger","Jaguar"]', 3),
  ('Nature', 'mcq', 'What name is given to animals that eat both plants and meat?', 'Omnivores', '["Herbivores","Omnivores","Carnivores","Insectivores"]', 1),
  ('Emoji', 'emoji', '🍕 🍝 🏛️ 🛵', 'Italy', '["Greece","Spain","Italy","Turkey"]', 1),
  ('Emoji', 'emoji', '⚽ 🎭 🌴 ☕', 'Brazil', '["Argentina","Colombia","Portugal","Brazil"]', 1),
  ('Emoji', 'emoji', '🐫 🔺 ☀️ 🏺', 'Egypt', '["Egypt","Morocco","Jordan","Oman"]', 1),
  ('Emoji', 'emoji', '🦁 👑 🌅 🎬', 'The Lion King', '["Madagascar","The Lion King","Tarzan","Jungle Book"]', 1),
  ('Emoji', 'emoji', '🕷️ 🕸️ 🏙️ 🎬', 'Spider-Man', '["Batman","Iron Man","Spider-Man","Venom"]', 1),
  ('Emoji', 'emoji', '⚡ 👓 🦉 🎬', 'Harry Potter', '["Percy Jackson","Doctor Strange","Merlin","Harry Potter"]', 1),
  ('Emoji', 'emoji', '☕ 🧜‍♀️ 💚', 'Starbucks', '["Starbucks","Costa Coffee","Dunkin''","Nespresso"]', 2),
  ('Emoji', 'emoji', '🎬 🔴 🍿 📺', 'Netflix', '["YouTube","Netflix","Hulu","Disney+"]', 1),
  ('Emoji', 'emoji', '👻 💛 📸', 'Snapchat', '["Instagram","TikTok","Snapchat","Pinterest"]', 1),
  ('Emoji', 'emoji', '🎵 🟢 🎧', 'Spotify', '["Apple Music","SoundCloud","Tidal","Spotify"]', 1),
  ('Emoji', 'emoji', '🦅 💚 🤍 ⚽', 'Super Eagles', '["Super Eagles","Black Stars","Atlas Lions","Bafana Bafana"]', 1),
  ('Emoji', 'emoji', '🍚 🍅 🌶️ 🔥', 'Jollof Rice', '["Fried Rice","Jollof Rice","Biryani","Paella"]', 1),
  ('Emoji', 'emoji', '🥊 🐝 🦋 👑', 'Muhammad Ali', '["Mike Tyson","Floyd Mayweather","Muhammad Ali","Anthony Joshua"]', 2),
  ('Emoji', 'emoji', '🐼 🥟 🏮 🐉', 'China', '["Japan","Vietnam","Thailand","China"]', 1),
  ('Emoji', 'emoji', '❄️ 👸 ⛄ 🎬', 'Frozen', '["Frozen","Tangled","Brave","Cinderella"]', 1),
  ('Emoji', 'emoji', '⛏️ 💎 🟩 🧱', 'Minecraft', '["Roblox","Minecraft","Fortnite","Lego"]', 1)
) AS v(category, kind, prompt, answer, options_json, difficulty)
WHERE NOT EXISTS (
  SELECT 1 FROM public.quiz_questions q
  WHERE lower(regexp_replace(btrim(q.prompt), '\s+', ' ', 'g'))
      = lower(regexp_replace(btrim(v.prompt), '\s+', ' ', 'g'))
);

-- Keep identity sequence aligned with max id.
SELECT setval(pg_get_serial_sequence('public.quiz_questions', 'id'), COALESCE((SELECT MAX(id) FROM public.quiz_questions), 1), true);

-- Update Quiz Duel game catalogue blurb.
UPDATE public.games SET note = '3:00 blitz — identical unique trivia and emoji puzzles' WHERE slug = 'quiz';

-- Close stale zero-stake practice room #42 stuck in playing since 2026-12-04.
UPDATE public.game_rooms SET state = 'cancelled', finished_at = now() WHERE id = 42 AND game = 'quiz' AND state = 'playing' AND is_practice = 1;

COMMIT;
