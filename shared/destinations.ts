import type { Day, HotelStay, ItineraryDoc, SceneKey, Settings, Brand } from './types'
import { addDays, todayIST, uid } from './format'
import { WORLD } from './world'

/** [title, city, description, activities, meals] */
type D = [string, string, string, string[], string?]
export interface Destination {
  key: string; name: string; aka?: string[]; international: boolean; scene: SceneKey; nights: number
  tagline: string; intro: string; highlights: string[]
  arrive: D; days: D[]; leave: string
  inc?: string[]; exc?: string[]; notes?: string[]
}

export const DESTINATIONS: Destination[] = [
  {
    key: 'dubai', name: 'Dubai', aka: ['uae', 'abu dhabi'], international: true, scene: 'dubai', nights: 4,
    tagline: 'Old Dubai, Burj Khalifa, a desert evening and Abu Dhabi',
    intro: 'You see the old creek and its souks, go up Burj Khalifa, spend an evening in the desert and take a day trip to Abu Dhabi. Pick-ups are from your hotel on every day.',
    highlights: ['Burj Khalifa observation deck, level 124', 'Desert safari with BBQ dinner', 'Dhow cruise with buffet dinner', 'Sheikh Zayed Grand Mosque, Abu Dhabi', 'Gold and Spice Souks by abra'],
    arrive: ['Arrival and Marina dhow cruise', 'Dubai', 'Your driver meets you at the airport and takes you to the hotel. In the evening, board a traditional wooden dhow for a buffet dinner as the Marina towers light up.', ['Airport pick-up', 'Dhow cruise at Dubai Marina'], 'd'],
    days: [
      ['Old Dubai and Burj Khalifa', 'Dubai', 'Start in Al Fahidi, cross the creek by abra and walk through the Spice and Gold Souks. After photo stops at Jumeirah Beach and Burj Al Arab, go up Burj Khalifa and stay on for the Dubai Fountain show.', ['Al Fahidi and abra ride', 'Gold and Spice Souks', 'Burj Khalifa level 124', 'Dubai Fountain show'], 'b'],
      ['Desert safari with BBQ dinner', 'Dubai', 'The morning is free for shopping or the pool. In the afternoon a 4x4 collects you for dune bashing, a sunset stop, camel rides and dinner at a desert camp with live shows.', ['Dune bashing in a 4x4', 'Sunset photo stop', 'Camel ride and henna', 'BBQ dinner with live shows'], 'bd'],
      ['Abu Dhabi day trip', 'Dubai', 'Drive to the UAE capital to see the Sheikh Zayed Grand Mosque, the Corniche and Heritage Village, with a photo stop on Yas Island before returning to Dubai.', ['Sheikh Zayed Grand Mosque', 'Corniche drive', 'Heritage Village', 'Yas Island photo stop'], 'b'],
      ['Museum of the Future and the Palm', 'Dubai', 'Visit the Museum of the Future, then ride the monorail across Palm Jumeirah to Atlantis. The evening is free at Palm West Beach or Dubai Mall.', ['Museum of the Future', 'Palm monorail', 'Atlantis photo stop'], 'b'],
      ['Miracle Garden and Global Village', 'Dubai', 'See Miracle Garden in bloom, then spend the evening at Global Village with its country pavilions, food streets and shows. Both are open in the winter season; we plan indoor attractions in summer.', ['Dubai Miracle Garden', 'Global Village'], 'b'],
    ],
    leave: 'After breakfast, check out and transfer to the airport for your flight home.',
    inc: ['UAE tourist visa assistance', 'Airport transfers and sightseeing on shared basis'],
    exc: ['Tourism Dirham fee, paid directly at the hotel'],
    notes: ['Passport must be valid for at least six months from the travel date.', 'Shoulders and knees must be covered at the Grand Mosque.'],
  },
  {
    key: 'corbett', name: 'Jim Corbett', aka: ['corbet', 'corbett', 'ramnagar', 'dhikala', 'safari'], international: false, scene: 'jungle', nights: 2,
    tagline: 'Jeep safaris and evenings by the Kosi',
    intro: 'Corbett became India’s first national park in 1936. You go into the forest by open jeep with a registered naturalist and stay close to the Kosi river near Ramnagar.',
    highlights: ['Open jeep safari with a registered naturalist', 'Riverside walk along the Kosi', 'Garjiya Devi Temple', 'Corbett Museum at Kaladhungi', 'Bonfire evening at the resort'],
    arrive: ['Arrive in the sal forest', 'Jim Corbett', 'Check in at your resort near Ramnagar and settle in over lunch. In the evening, walk to the Kosi river and gather around the bonfire, where the naturalist explains how the safari works.', ['Resort check-in', 'Kosi riverside walk', 'Bonfire evening'], 'ld'],
    days: [
      ['Morning safari and Garjiya Temple', 'Jim Corbett', 'Leave before sunrise for a jeep safari through sal forest and grassland, looking for tiger, elephant, deer and hornbill. After a late breakfast, visit Garjiya Devi Temple on its rock in the river.', ['Morning jeep safari', 'Birding with a naturalist', 'Garjiya Devi Temple'], 'bld'],
      ['Second zone and Corbett Falls', 'Jim Corbett', 'Take a second safari in a different zone to improve your chances. In the afternoon, visit Corbett Falls and the museum in Jim Corbett’s old winter home at Kaladhungi.', ['Jeep safari in a second zone', 'Corbett Falls', 'Corbett Museum, Kaladhungi'], 'bld'],
      ['Day trip to Nainital', 'Jim Corbett', 'Drive up into the hills for a day at Nainital: a boat ride on Naini Lake, Naina Devi Temple and Mall Road, returning to the resort by dinner.', ['Naini Lake boating', 'Naina Devi Temple', 'Mall Road'], 'bd'],
    ],
    leave: 'After breakfast, check out and start your drive home.',
    inc: ['Jeep safari permit, jeep and driver', 'Naturalist guide on safari'],
    exc: ['Camera fees inside the park'],
    notes: ['Original photo ID is required at the gate and must match the permit.', 'Safari zones depend on forest department availability. Most core zones close during the monsoon.', 'Wildlife sightings are a matter of luck and cannot be guaranteed.', 'Please wear earthy colours and avoid perfume on safari.'],
  },
  {
    key: 'kerala', name: 'Kerala', aka: ['munnar', 'alleppey', 'cochin', 'kochi'], international: false, scene: 'kerala', nights: 5,
    tagline: 'Munnar, Thekkady, Alleppey and Kovalam by private car',
    intro: 'The route runs from the tea gardens of Munnar down to Thekkady, a night on a houseboat at Alleppey and the beach at Kovalam. The same car and driver stay with you from Cochin onwards.',
    highlights: ['Private houseboat night at Alleppey', 'Tea gardens of Munnar', 'Spice plantation walk in Thekkady', 'Kathakali and Kalaripayattu show', 'Fort Kochi’s Chinese fishing nets'],
    arrive: ['Cochin to Munnar', 'Munnar', 'Your driver meets you at Cochin airport for the scenic climb to Munnar, stopping at Cheeyappara and Valara waterfalls along the way.', ['Airport pick-up', 'Cheeyappara and Valara falls'], 'd'],
    days: [
      ['Munnar tea country', 'Munnar', 'Spend the day among the tea gardens. Visit Eravikulam National Park, home of the Nilgiri tahr, then the Tea Museum, Mattupetty Dam and Echo Point.', ['Eravikulam National Park', 'Tea Museum', 'Mattupetty Dam', 'Echo Point'], 'b'],
      ['To Thekkady and its spice gardens', 'Thekkady', 'Drive through cardamom hills to Thekkady. Tour a spice plantation in the afternoon and watch Kathakali and Kalaripayattu in the evening.', ['Spice plantation walk', 'Kathakali performance', 'Kalaripayattu show'], 'b'],
      ['Alleppey houseboat', 'Alleppey', 'Board your private houseboat at noon and drift past paddy fields, villages and coconut groves. Meals are cooked fresh on board.', ['Private houseboat cruise', 'Village and paddy views', 'Kerala meals on board'], 'bld'],
      ['Kovalam beach', 'Kovalam', 'Drive south to Kovalam. Relax at Lighthouse Beach and stay for the sunset over the Arabian Sea.', ['Lighthouse Beach', 'Sunset by the sea'], 'b'],
      ['Trivandrum and Kanyakumari', 'Kovalam', 'Take a day trip to the southern tip of India. See Vivekananda Rock Memorial and Padmanabhapuram Palace on the way.', ['Kanyakumari', 'Vivekananda Rock Memorial', 'Padmanabhapuram Palace'], 'b'],
    ],
    leave: 'After breakfast, transfer to the airport or station for your journey home.',
    inc: ['Private AC houseboat with all meals', 'Private AC car with driver for the full route'],
    notes: ['Houseboat AC normally runs from 9 pm to 6 am.', 'Eravikulam National Park closes for a few weeks each year in the calving season, usually February to March.'],
  },
  {
    key: 'rajasthan', name: 'Rajasthan', aka: ['jaipur', 'udaipur', 'jodhpur', 'jaisalmer'], international: false, scene: 'rajasthan', nights: 6,
    tagline: 'Jaipur, Jodhpur, Jaisalmer and Udaipur by private car',
    intro: 'You travel by road from Jaipur to Udaipur, with a night at a desert camp near Jaisalmer. The longest drive is Jodhpur to Jaisalmer, about five hours.',
    highlights: ['Amber Fort and the Pink City', 'Mehrangarh Fort, Jodhpur', 'Desert camp in the Thar dunes', 'Boat ride on Lake Pichola', 'Chokhi Dhani village evening'],
    arrive: ['Welcome to the Pink City', 'Jaipur', 'Arrive in Jaipur and check in. In the evening, enjoy folk music, puppets and a Rajasthani thali at Chokhi Dhani.', ['Airport or station pick-up', 'Chokhi Dhani village evening'], 'd'],
    days: [
      ['Amber Fort and old Jaipur', 'Jaipur', 'Explore Amber Fort in the cool of the morning. Continue to Jal Mahal, City Palace, Jantar Mantar and Hawa Mahal, then shop for block prints and blue pottery.', ['Amber Fort', 'City Palace', 'Jantar Mantar', 'Hawa Mahal'], 'b'],
      ['Jodhpur, the Blue City', 'Jodhpur', 'Drive to Jodhpur. Walk the ramparts of Mehrangarh for the view over blue rooftops, visit Jaswant Thada, and browse Sardar Market by the clock tower.', ['Mehrangarh Fort', 'Jaswant Thada', 'Clock Tower market'], 'b'],
      ['Into the Thar', 'Jaisalmer', 'Head west to the Sam dunes near Jaisalmer. Ride a camel at sunset, then enjoy folk music and dinner under the stars at your desert camp.', ['Camel ride at sunset', 'Folk music and dance', 'Desert camp dinner'], 'bd'],
      ['Golden Fort of Jaisalmer', 'Jaisalmer', 'Visit Sonar Qila, one of the few forts in the world where people still live. See Patwon ki Haveli and Gadisar Lake.', ['Jaisalmer Fort', 'Patwon ki Haveli', 'Gadisar Lake'], 'b'],
      ['Ranakpur to Udaipur', 'Udaipur', 'Travel to Udaipur by way of the marble Jain temples at Ranakpur. Spend the evening by Lake Pichola.', ['Ranakpur Jain Temple', 'Lakeside evening'], 'b'],
      ['City of Lakes', 'Udaipur', 'Tour the City Palace, Jagdish Temple and Saheliyon ki Bari, then take a boat across Lake Pichola before sunset.', ['City Palace', 'Jagdish Temple', 'Saheliyon ki Bari', 'Lake Pichola boat ride'], 'b'],
    ],
    leave: 'After breakfast, transfer to the airport or station.',
    inc: ['Private AC car with driver for the full route'], exc: ['Monument entry fees unless mentioned'],
  },
  {
    key: 'kashmir', name: 'Kashmir', aka: ['srinagar', 'gulmarg', 'pahalgam'], international: false, scene: 'kashmir', nights: 5,
    tagline: 'Srinagar, Gulmarg and Pahalgam',
    intro: 'You start with a night on a Dal Lake houseboat, go up to Gulmarg for the gondola and stay two nights by the Lidder river in Pahalgam before coming back to Srinagar.',
    highlights: ['A night in a Dal Lake houseboat', 'Shikara ride at sunset', 'Gulmarg Gondola', 'Betaab and Aru valleys', 'Mughal gardens of Srinagar'],
    arrive: ['Srinagar and Dal Lake', 'Srinagar', 'Land in Srinagar and check in to your houseboat. Take a shikara across Dal Lake as the sun sets behind the Pir Panjal hills.', ['Airport pick-up', 'Shikara ride on Dal Lake'], 'd'],
    days: [
      ['Gulmarg, meadow of flowers', 'Gulmarg', 'Drive to Gulmarg and take the gondola up towards Kongdori. In winter there is snow play and skiing; in summer, wildflower walks.', ['Gulmarg Gondola phase 1', 'Meadow walk or snow play'], 'bd'],
      ['To Pahalgam along the Lidder', 'Pahalgam', 'Pass the saffron fields of Pampore and the ruins at Awantipora on the way to Pahalgam, where you can relax by the river.', ['Pampore saffron fields', 'Awantipora ruins', 'Lidder riverside'], 'bd'],
      ['Valleys of Pahalgam', 'Pahalgam', 'Visit Betaab Valley, Aru Valley and Chandanwari in a local union taxi. Pony rides to Baisaran are available on request, when open.', ['Betaab Valley', 'Aru Valley', 'Chandanwari'], 'bd'],
      ['Mughal gardens', 'Srinagar', 'Return to Srinagar and walk the terraces of Nishat Bagh, Shalimar Bagh and Chashme Shahi. Visit Shankaracharya Temple for the view over the city.', ['Nishat Bagh', 'Shalimar Bagh', 'Shankaracharya Temple'], 'bd'],
      ['Sonamarg day trip', 'Srinagar', 'Drive beside the Sindh river to Sonamarg. Walk or ride a pony towards Thajiwas glacier.', ['Sindh Valley drive', 'Thajiwas glacier'], 'bd'],
    ],
    leave: 'After breakfast, transfer to Srinagar airport. Please allow extra time for security checks.',
    exc: ['Gondola tickets, pony rides and union taxis unless mentioned'],
    notes: ['Prepaid SIM cards from other states may not work in Jammu and Kashmir.', 'Gondola tickets sell out early in season and depend on weather.'],
  },
  {
    key: 'himachal', name: 'Shimla and Manali', aka: ['himachal', 'manali', 'shimla', 'kullu'], international: false, scene: 'himalaya', nights: 5,
    tagline: 'Shimla and Manali by private car',
    intro: 'You drive up from Chandigarh to Shimla and then along the Beas to Manali. One day is kept for Solang Valley and the Atal Tunnel.',
    highlights: ['Solang Valley adventure day', 'Atal Tunnel and Sissu', 'Hadimba Temple in the cedars', 'Kufri viewpoints', 'The Ridge and Mall Road, Shimla'],
    arrive: ['Up to Shimla', 'Shimla', 'Meet your driver in Chandigarh or Kalka and climb through pine forest to Shimla. Spend the evening on the Ridge and Mall Road.', ['Pick-up from Chandigarh', 'The Ridge and Mall Road'], 'd'],
    days: [
      ['Kufri and Jakhu', 'Shimla', 'Take an excursion to Kufri for wide Himalayan views, then visit Jakhu Temple and the colonial buildings of Shimla.', ['Kufri', 'Jakhu Temple', 'Christ Church'], 'bd'],
      ['Kullu Valley to Manali', 'Manali', 'Drive along the Beas river to Manali, stopping at Pandoh Dam and in Kullu for shawls. River rafting is available on the way.', ['Pandoh Dam', 'Kullu shawl workshops', 'Beas river views'], 'bd'],
      ['Solang Valley and Atal Tunnel', 'Manali', 'Spend the day at Solang for paragliding, zorbing or snow play, then pass through the Atal Tunnel to Sissu when the road is open.', ['Solang Valley', 'Atal Tunnel', 'Sissu waterfall view'], 'bd'],
      ['Old Manali', 'Manali', 'Visit Hadimba Temple among tall cedars, Vashisht hot springs and the cafes of Old Manali.', ['Hadimba Temple', 'Vashisht hot springs', 'Old Manali cafes'], 'bd'],
      ['Kasol and Manikaran', 'Manali', 'Take a day trip into the Parvati Valley to visit riverside Kasol and the hot springs at Manikaran Sahib gurudwara.', ['Kasol', 'Manikaran Sahib'], 'bd'],
    ],
    leave: 'After breakfast, start the drive back to Chandigarh for your onward journey.',
    inc: ['Private car with driver from Chandigarh and back'],
    notes: ['Rohtang Pass needs a separate permit and is subject to weather.'],
  },
  {
    key: 'nainital', name: 'Nainital and Mussoorie', aka: ['uttarakhand', 'mussoorie', 'rishikesh', 'haridwar'], international: false, scene: 'himalaya', nights: 5,
    tagline: 'Nainital, Rishikesh and Mussoorie by road',
    intro: 'You stay by Naini Lake first, then in Rishikesh for the Ganga aarti, and finish in Mussoorie. The trip ends in Dehradun, so you do not drive back the same way.',
    highlights: ['Boating on Naini Lake', 'Ganga aarti at Rishikesh', 'Kempty Falls', 'Lake tour of Bhimtal and Sattal', 'Snow View Point'],
    arrive: ['Arrive in Nainital', 'Nainital', 'Drive up to Nainital, check in and stroll along the lake. The evening is free for Mall Road.', ['Pick-up', 'Naini Lake promenade'], 'd'],
    days: [
      ['Lake district tour', 'Nainital', 'Visit Bhimtal, Sattal and Naukuchiatal, then return for boating on Naini Lake and the cable car to Snow View Point.', ['Bhimtal and Sattal', 'Naini Lake boating', 'Snow View Point'], 'bd'],
      ['Rishikesh and the Ganga aarti', 'Rishikesh', 'Descend to the plains and drive to Rishikesh. Walk across the bridge at Ram Jhula and attend the evening aarti.', ['Ram Jhula', 'Ganga aarti'], 'bd'],
      ['Queen of the Hills', 'Mussoorie', 'Drive to Mussoorie through Dehradun. Ride the ropeway to Gun Hill and walk Camel’s Back Road.', ['Gun Hill', 'Camel’s Back Road'], 'bd'],
      ['Kempty Falls and Landour', 'Mussoorie', 'See Kempty Falls in the morning, then spend a slow afternoon among the bakeries and lanes of Landour.', ['Kempty Falls', 'Lal Tibba', 'Landour bazaar'], 'bd'],
    ],
    leave: 'After breakfast, drive down to Dehradun for your onward journey.',
    inc: ['Private car with driver for the full route'],
  },
  {
    key: 'ladakh', name: 'Leh Ladakh', aka: ['leh', 'ladakh', 'pangong', 'nubra'], international: false, scene: 'himalaya', nights: 6,
    tagline: 'Leh, Nubra and Pangong, with two nights to acclimatise',
    intro: 'You spend the first two nights in Leh to get used to the height, then cross Khardung La to Nubra and go on to Pangong Lake.',
    highlights: ['Pangong Lake', 'Khardung La pass', 'Bactrian camels at Hunder', 'Thiksey Monastery', 'Confluence of the Indus and Zanskar'],
    arrive: ['Leh, take it slow', 'Leh', 'Land in Leh at about 3,500 metres. Rest completely for the day so your body can adjust, with an easy walk to the market if you feel well.', ['Airport pick-up', 'Acclimatisation rest'], 'd'],
    days: [
      ['Sham Valley', 'Leh', 'Drive west to the Hall of Fame, Magnetic Hill, Gurudwara Pathar Sahib and the confluence of the Indus and Zanskar rivers.', ['Hall of Fame', 'Magnetic Hill', 'Indus-Zanskar confluence'], 'bd'],
      ['Over Khardung La to Nubra', 'Nubra', 'Cross Khardung La into the Nubra Valley. Visit Diskit Monastery and the sand dunes at Hunder.', ['Khardung La', 'Diskit Monastery', 'Hunder dunes'], 'bd'],
      ['Nubra to Pangong', 'Pangong', 'Follow the Shyok river to Pangong Lake and spend the evening watching the water change colour.', ['Shyok Valley drive', 'Pangong Lake sunset'], 'bd'],
      ['Sunrise at Pangong, back to Leh', 'Leh', 'Wake early for sunrise, then return over Chang La with stops at Hemis and Thiksey monasteries.', ['Pangong sunrise', 'Chang La', 'Thiksey Monastery'], 'bd'],
      ['Leh Palace and Shanti Stupa', 'Leh', 'Spend an easy day around town at Leh Palace, Shanti Stupa and the old bazaar.', ['Leh Palace', 'Shanti Stupa', 'Leh bazaar'], 'bd'],
    ],
    leave: 'After an early breakfast, transfer to Leh airport for your flight.',
    inc: ['Inner Line Permits', 'Oxygen cylinder in the vehicle'],
    notes: ['Consult your doctor before travel if you have a heart, lung or blood pressure condition.', 'Only postpaid mobile connections work in Ladakh.'],
  },
  {
    key: 'golden-triangle', name: 'Delhi, Agra and Jaipur', aka: ['golden triangle', 'agra', 'taj mahal', 'delhi'], international: false, scene: 'taj', nights: 4,
    tagline: 'Delhi, Agra and Jaipur by private car',
    intro: 'Delhi, Agra and Jaipur in one loop, with the Taj Mahal at sunrise and a stop at Fatehpur Sikri on the way to Jaipur.',
    highlights: ['Taj Mahal at sunrise', 'Amber Fort, Jaipur', 'Fatehpur Sikri', 'Old Delhi rickshaw ride', 'Hawa Mahal'],
    arrive: ['Delhi, old and new', 'Delhi', 'Arrive in Delhi and check in. Drive past India Gate and Rashtrapati Bhavan, with a stop at Qutub Minar or Humayun’s Tomb.', ['Airport pick-up', 'India Gate', 'Humayun’s Tomb'], ''],
    days: [
      ['To Agra', 'Agra', 'Take a rickshaw through Old Delhi, then drive down the expressway to Agra. Visit Agra Fort and watch the sunset from Mehtab Bagh.', ['Old Delhi rickshaw ride', 'Agra Fort', 'Mehtab Bagh sunset'], 'b'],
      ['Taj at sunrise, on to Jaipur', 'Jaipur', 'See the Taj Mahal in first light, then drive to Jaipur by way of the abandoned Mughal city of Fatehpur Sikri.', ['Taj Mahal at sunrise', 'Fatehpur Sikri'], 'b'],
      ['Jaipur, the Pink City', 'Jaipur', 'Explore Amber Fort, City Palace and Jantar Mantar, with a photo stop at Hawa Mahal and time for the bazaars.', ['Amber Fort', 'City Palace', 'Hawa Mahal'], 'b'],
    ],
    leave: 'After breakfast, drive to Delhi airport for your onward flight.',
    inc: ['Private AC car with driver', 'Local guide in each city'], notes: ['The Taj Mahal is closed on Fridays.'],
  },
  {
    key: 'goa', name: 'Goa', international: false, scene: 'beach', nights: 3,
    tagline: 'Beaches, Old Goa and an evening on the Mandovi',
    intro: 'One day goes to the forts and beaches of the north, one to Old Goa and a river cruise. There is free time for the beach in between.',
    highlights: ['North Goa beaches and Fort Aguada', 'Old Goa’s Basilica of Bom Jesus', 'Sunset cruise on the Mandovi', 'Quiet beaches of South Goa'],
    arrive: ['Arrive in Goa', 'Goa', 'Arrive in Goa and check in to your hotel. The rest of the day is free for the beach.', ['Airport or station pick-up', 'Beach evening'], ''],
    days: [
      ['North Goa', 'Goa', 'Visit Fort Aguada, Calangute, Baga and Anjuna, ending with sunset at Chapora Fort.', ['Fort Aguada', 'Calangute and Baga', 'Chapora Fort sunset'], 'b'],
      ['Old Goa and a river cruise', 'Goa', 'See the Basilica of Bom Jesus, Se Cathedral and Mangeshi Temple. In the evening, take a cruise on the Mandovi with live music.', ['Basilica of Bom Jesus', 'Mangeshi Temple', 'Mandovi river cruise'], 'b'],
      ['Dudhsagar and spice plantation', 'Goa', 'Take a day trip to Dudhsagar Falls by jeep, when open, with lunch at a spice plantation.', ['Dudhsagar Falls', 'Spice plantation lunch'], 'bl'],
      ['South Goa at leisure', 'Goa', 'Spend a slow day at Colva, Benaulim or Palolem.', ['Palolem Beach', 'Cabo de Rama viewpoint'], 'b'],
    ],
    leave: 'After breakfast, transfer to the airport or station.', exc: ['Water sports unless mentioned'],
  },
  {
    key: 'andaman', name: 'Andaman', aka: ['havelock', 'port blair', 'neil island'], international: false, scene: 'beach', nights: 5,
    tagline: 'Port Blair, Havelock and Neil Island',
    intro: 'You visit Cellular Jail in Port Blair, then go by ferry to Havelock for Radhanagar Beach and snorkelling, and on to Neil Island. Ferry seats are booked with the package.',
    highlights: ['Radhanagar Beach', 'Snorkelling at Elephant Beach', 'Cellular Jail light and sound show', 'Natural Bridge, Neil Island', 'Private ferry between islands'],
    arrive: ['Port Blair', 'Port Blair', 'Arrive in Port Blair and check in. Visit Cellular Jail and stay for the evening light and sound show.', ['Airport pick-up', 'Cellular Jail', 'Light and sound show'], ''],
    days: [
      ['Ferry to Havelock', 'Havelock', 'Take a morning ferry to Swaraj Dweep (Havelock). Spend the afternoon at Radhanagar, often named among Asia’s best beaches.', ['Private ferry', 'Radhanagar Beach'], 'b'],
      ['Elephant Beach', 'Havelock', 'Go by speedboat to Elephant Beach to snorkel over shallow reefs. Sea walk and scuba are available as extras.', ['Speedboat ride', 'Snorkelling', 'Beach time'], 'b'],
      ['Neil Island', 'Neil Island', 'Continue by ferry to Shaheed Dweep (Neil Island). See the Natural Bridge at low tide and sunset at Laxmanpur Beach.', ['Ferry to Neil', 'Natural Bridge', 'Laxmanpur Beach'], 'b'],
      ['Bharatpur Beach and return', 'Port Blair', 'Spend the morning at Bharatpur Beach, then take the ferry back to Port Blair for souvenir shopping.', ['Bharatpur Beach', 'Ferry to Port Blair', 'Sagarika emporium'], 'b'],
      ['Ross and North Bay', 'Port Blair', 'Tour the ruins on Netaji Subhas Chandra Bose Island (Ross) and the coral at North Bay.', ['Ross Island', 'North Bay'], 'b'],
    ],
    leave: 'After breakfast, transfer to Port Blair airport.',
    inc: ['Private ferry tickets between islands'], exc: ['Scuba diving, sea walk and water sports'], notes: ['Ferry timings can change with sea conditions.'],
  },
  {
    key: 'bali', name: 'Bali', aka: ['ubud', 'indonesia'], international: true, scene: 'temple', nights: 5,
    tagline: 'Kuta and Nusa Penida, then Ubud',
    intro: 'You stay by the beach in Kuta first, with a day trip to Nusa Penida, and then move up to Ubud for the rice terraces and Mount Batur.',
    highlights: ['Nusa Penida and Kelingking Beach', 'Tegallalang rice terraces', 'Uluwatu sunset and Kecak dance', 'Bali swing in Ubud', 'Seafood dinner at Jimbaran'],
    arrive: ['Arrive in Bali', 'Kuta', 'Your driver meets you at Denpasar airport and takes you to your hotel. Unwind by the beach.', ['Airport pick-up', 'Beach evening'], ''],
    days: [
      ['Nusa Penida island', 'Kuta', 'Take a fast boat to Nusa Penida to see Kelingking Beach, Broken Beach and Angel’s Billabong.', ['Fast boat transfer', 'Kelingking Beach', 'Broken Beach'], 'bl'],
      ['Uluwatu and Jimbaran', 'Kuta', 'Enjoy water sports at Tanjung Benoa, then watch the Kecak dance at clifftop Uluwatu and have dinner on Jimbaran beach.', ['Tanjung Benoa', 'Uluwatu Temple', 'Kecak dance', 'Jimbaran dinner'], 'bd'],
      ['To Ubud', 'Ubud', 'Travel to Ubud past the Tegallalang rice terraces. Try the Bali swing and visit the Sacred Monkey Forest.', ['Tegallalang terraces', 'Bali swing', 'Monkey Forest'], 'b'],
      ['Kintamani volcano', 'Ubud', 'See Mount Batur from Kintamani, bathe at Tirta Empul holy spring, and taste coffee at a local plantation.', ['Mount Batur view', 'Tirta Empul', 'Coffee plantation'], 'b'],
      ['Tanah Lot sunset', 'Ubud', 'Visit Ulun Danu Bratan on its lake and end the day at Tanah Lot, the temple on the sea.', ['Ulun Danu Bratan', 'Tanah Lot sunset'], 'b'],
    ],
    leave: 'After breakfast, transfer to Denpasar airport.',
    inc: ['Private transfers with English-speaking driver'], exc: ['Visa on arrival fee and Bali tourist levy'],
    notes: ['Passport must be valid for at least six months.'],
  },
  {
    key: 'thailand', name: 'Thailand', aka: ['bangkok', 'pattaya'], international: true, scene: 'temple', nights: 5,
    tagline: 'Pattaya first, then Bangkok',
    intro: 'You start by the sea in Pattaya with a speedboat trip to Koh Larn, then move to Bangkok for the temples, a river dinner cruise and Safari World.',
    highlights: ['Coral Island by speedboat', 'Alcazar cabaret show', 'Bangkok temple tour', 'Safari World and Marine Park', 'Chao Phraya dinner cruise'],
    arrive: ['Bangkok to Pattaya', 'Pattaya', 'Land in Bangkok and drive to Pattaya. In the evening, enjoy the Alcazar cabaret show.', ['Airport pick-up', 'Alcazar show'], ''],
    days: [
      ['Coral Island', 'Pattaya', 'Go by speedboat to Koh Larn for clear water and beach time, with an Indian lunch on return.', ['Speedboat to Koh Larn', 'Beach time', 'Indian lunch'], 'bl'],
      ['Nong Nooch and Bangkok', 'Bangkok', 'Tour Nong Nooch Tropical Garden and its cultural show, then drive to Bangkok.', ['Nong Nooch garden', 'Cultural show'], 'b'],
      ['Temples and river cruise', 'Bangkok', 'Visit the Golden Buddha and the Reclining Buddha at Wat Pho. End with a dinner cruise on the Chao Phraya.', ['Golden Buddha', 'Wat Pho', 'Chao Phraya dinner cruise'], 'bd'],
      ['Safari World', 'Bangkok', 'Spend a full day at Safari World and Marine Park with lunch included.', ['Safari World', 'Marine Park shows'], 'bl'],
      ['Shopping day', 'Bangkok', 'Take a free day for Pratunam, MBK and Chatuchak market, open at weekends.', ['Pratunam', 'MBK Center'], 'b'],
    ],
    leave: 'After breakfast, transfer to Bangkok airport.', notes: ['Entry rules for Indian passport holders change from time to time. We confirm the current rule before you travel.'],
  },
  {
    key: 'singapore', name: 'Singapore', aka: ['sentosa'], international: true, scene: 'city', nights: 4,
    tagline: 'City tour, Universal Studios and Sentosa',
    intro: 'You see the city and Gardens by the Bay, then have a full day at Universal Studios and another on Sentosa. The hotel stays the same throughout.',
    highlights: ['Universal Studios Singapore', 'Gardens by the Bay domes', 'Night Safari', 'Sentosa cable car', 'Marina Bay skyline'],
    arrive: ['Arrival and Night Safari', 'Singapore', 'Arrive at Changi and check in. In the evening, ride the tram through the Night Safari.', ['Airport pick-up', 'Night Safari with tram'], ''],
    days: [
      ['City tour and Gardens by the Bay', 'Singapore', 'See the Merlion, Chinatown and Little India. In the afternoon, visit the Flower Dome and Cloud Forest and stay for the Supertree light show.', ['Merlion Park', 'Little India', 'Flower Dome and Cloud Forest', 'Supertree light show'], 'b'],
      ['Universal Studios', 'Singapore', 'Spend a full day at Universal Studios Singapore on Sentosa Island.', ['Universal Studios day pass'], 'b'],
      ['Sentosa Island', 'Singapore', 'Ride the cable car, visit Madame Tussauds and the oceanarium, and watch Wings of Time by the beach.', ['Cable car', 'Madame Tussauds', 'Wings of Time'], 'b'],
      ['Mandai wildlife', 'Singapore', 'Choose between Singapore Zoo, River Wonders and Bird Paradise, then shop along Orchard Road.', ['Singapore Zoo or Bird Paradise', 'Orchard Road'], 'b'],
    ],
    leave: 'After breakfast, transfer to Changi. Arrive early to see the Jewel waterfall.',
    inc: ['Singapore tourist visa assistance'], notes: ['Submit the SG Arrival Card within three days before arrival.'],
  },
  {
    key: 'maldives', name: 'Maldives', aka: ['male'], international: true, scene: 'beach', nights: 4,
    tagline: 'Beach villa first, then a water villa',
    intro: 'You stay on one resort island, with the first nights in a beach villa and the last ones in a water villa. Speedboat transfers from Malé are included.',
    highlights: ['Overwater villa stay', 'Snorkelling on the house reef', 'Sunset dolphin cruise', 'Candlelight dinner on the beach', 'Return speedboat transfers'],
    arrive: ['Welcome to your island', 'Maldives', 'Land at Velana airport and board the speedboat to your resort. Check in to your beach villa and take a first swim.', ['Speedboat transfer', 'Beach villa check-in'], 'd'],
    days: [
      ['House reef', 'Maldives', 'Snorkel straight from the beach over coral and reef fish. Spend the afternoon at the pool or spa.', ['Guided snorkelling', 'Resort at leisure'], 'bld'],
      ['Move to your water villa', 'Maldives', 'Shift to your overwater villa with steps into the lagoon. In the evening, look for dolphins on a sunset cruise.', ['Water villa check-in', 'Sunset dolphin cruise'], 'bld'],
      ['Sandbank and candlelight dinner', 'Maldives', 'Visit a sandbank for photographs and swimming, then enjoy a private dinner on the beach.', ['Sandbank visit', 'Candlelight dinner'], 'bld'],
    ],
    leave: 'After breakfast, take the speedboat back to Velana airport.',
    inc: ['Return speedboat transfers'], notes: ['Fill in the IMUGA traveller declaration within 96 hours before arrival.'],
  },
  {
    key: 'vietnam', name: 'Vietnam', aka: ['hanoi', 'da nang', 'ha long'], international: true, scene: 'temple', nights: 6,
    tagline: 'Hanoi, a night on Ha Long Bay, Da Nang and Hoi An',
    intro: 'You go from Hanoi to an overnight cruise on Ha Long Bay, then fly south to Da Nang for Ba Na Hills and Hoi An.',
    highlights: ['Overnight cruise in Ha Long Bay', 'Golden Bridge at Ba Na Hills', 'Hoi An lantern town', 'Hanoi Old Quarter', 'Coconut basket boat ride'],
    arrive: ['Hanoi', 'Hanoi', 'Arrive in Hanoi and check in. Walk around Hoan Kiem Lake and try your first egg coffee.', ['Airport pick-up', 'Hoan Kiem Lake'], ''],
    days: [
      ['Ha Long Bay cruise', 'Ha Long Bay', 'Drive to Ha Long and board your cruise. Kayak between limestone islands and sleep on the water.', ['Cruise check-in', 'Kayaking', 'Seafood dinner on board'], 'bld'],
      ['Back to Hanoi', 'Hanoi', 'Take in sunrise tai chi and a cave visit before returning to Hanoi for a street-food evening.', ['Sung Sot Cave', 'Old Quarter food walk'], 'bl'],
      ['Fly to Da Nang', 'Da Nang', 'Fly to Da Nang. Visit Marble Mountains and My Khe Beach, and see Dragon Bridge at night.', ['Marble Mountains', 'My Khe Beach', 'Dragon Bridge'], 'b'],
      ['Ba Na Hills', 'Da Nang', 'Ride the cable car to Ba Na Hills and walk across the Golden Bridge, held up by giant stone hands.', ['Ba Na Hills cable car', 'Golden Bridge', 'French Village'], 'bl'],
      ['Hoi An lanterns', 'Da Nang', 'Ride a basket boat through the coconut forest, then wander Hoi An’s old town as the lanterns are lit.', ['Basket boat ride', 'Hoi An Ancient Town', 'Lantern boat'], 'bd'],
    ],
    leave: 'After breakfast, transfer to Da Nang airport.', inc: ['Vietnam e-visa assistance'], exc: ['Domestic flight from Hanoi to Da Nang'],
  },
  {
    key: 'europe', name: 'Switzerland and Paris', aka: ['europe', 'paris', 'switzerland', 'zurich', 'interlaken'], international: true, scene: 'alps', nights: 6,
    tagline: 'Interlaken and Paris, by train',
    intro: 'You stay in Interlaken for Jungfraujoch and Mount Titlis, then take the train to Paris. The Swiss Travel Pass and the train to Paris are included.',
    highlights: ['Jungfraujoch, Top of Europe', 'Mount Titlis rotating cable car', 'Eiffel Tower second level', 'Seine river cruise', 'TGV Lyria train to Paris'],
    arrive: ['Zurich to Interlaken', 'Interlaken', 'Arrive in Zurich and travel by train to Interlaken, set between two lakes.', ['Swiss Travel Pass', 'Lakeside walk'], ''],
    days: [
      ['Jungfraujoch', 'Interlaken', 'Ride cogwheel trains and the Eiger Express to Jungfraujoch at 3,454 metres. Visit the Ice Palace and see the Aletsch Glacier.', ['Eiger Express', 'Ice Palace', 'Aletsch Glacier view'], 'b'],
      ['Mount Titlis and Lucerne', 'Interlaken', 'Take the rotating cable car up Mount Titlis, then walk across Lucerne’s Chapel Bridge.', ['Titlis Rotair', 'Chapel Bridge', 'Lake Lucerne'], 'b'],
      ['Train to Paris', 'Paris', 'Cross into France on the TGV. In the evening, cruise the Seine past Notre-Dame and the Louvre.', ['High-speed train', 'Seine river cruise'], 'b'],
      ['Paris highlights', 'Paris', 'Visit the Eiffel Tower, Arc de Triomphe and Champs-Élysées, then walk up to Montmartre for sunset.', ['Eiffel Tower level 2', 'Arc de Triomphe', 'Montmartre'], 'b'],
      ['Louvre or Disneyland', 'Paris', 'Choose between art at the Louvre and a full day at Disneyland Paris.', ['Louvre Museum or Disneyland Paris'], 'b'],
    ],
    leave: 'After breakfast, transfer to Charles de Gaulle airport.',
    inc: ['Swiss Travel Pass and train to Paris', 'Schengen visa assistance'], exc: ['City tax, paid directly at hotels'],
    notes: ['Apply for the Schengen visa at least six to eight weeks before travel.'],
  },
  ...WORLD,
]

export function findDestination(q: string): Destination | undefined {
  const s = (q || '').toLowerCase().trim(); if (!s) return
  // Whole words only, so "Romania" is not taken for Oman. The longest name wins, so "Phuket" is not taken for the wider Thailand plan.
  const has = (n: string) => new RegExp(`(^|[^\\p{L}])${n.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'u').test(s)
  const exact = DESTINATIONS.find((d) => d.key === s || d.name.toLowerCase() === s); if (exact) return exact
  let best: Destination | undefined, top = 0
  for (const d of DESTINATIONS) for (const n of [d.name, ...(d.aka || [])]) if (n.length > top && has(n)) { best = d; top = n.length }
  return best
}

const BASE_INC = ['Accommodation in the hotels listed or similar', 'Meals as shown in the day plan', 'Transfers and sightseeing as per the itinerary', 'Support on call throughout the trip']
const BASE_EXC = ['Flights and train tickets unless mentioned', 'Lunches and dinners not listed', 'Tips, laundry and personal expenses', 'Travel insurance', 'Anything not listed under inclusions']

export const newDay = (d: Partial<Day> = {}): Day => ({ id: uid(), title: '', city: '', text: '', activities: [], meals: { b: false, l: false, d: false }, stay: '', transfer: '', media_id: null, ...d })
const toDay = ([title, city, text, activities, m = '']: D): Day =>
  newDay({ title, city, text, activities: [...activities], meals: { b: m.includes('b'), l: m.includes('l'), d: m.includes('d') }, stay: city })

/** Consecutive nights in one city become one hotel row. */
export function staysFrom(days: Day[], stars = 4): HotelStay[] {
  const out: HotelStay[] = []
  for (const d of days.slice(0, -1)) {
    const last = out[out.length - 1]
    if (last && last.city === d.city) last.nights++
    else out.push({ id: uid(), city: d.city, name: `${stars}-star hotel, to be confirmed`, stars, nights: 1, room: 'Standard room', meal: 'Breakfast' })
  }
  return out
}

export function emptyDoc(brand: Partial<Brand>, s: Settings): ItineraryDoc {
  return {
    kind: 'package', tour: 'private', title: '', subtitle: '', customer: '', destination: '', scene: brand.scene || 'voyage', cover_media_id: null, pictures: 'photo',
    start_date: '', valid_till: addDays(todayIST(), s.quote_valid_days), nights: 3, adults: 2, children: 0, international: false,
    intro: '', highlights: [], days: [], options: [{ id: uid(), name: 'Standard', adult: 0, child: 0, total: 0, hotels: [] }], flights: [], cabs: [], sights: [], visas: [], files: [], order: ['flights', 'hotels', 'cabs', 'sights', 'visa', 'price'],
    inclusions: [...BASE_INC], exclusions: [...BASE_EXC], notes: [], payment_terms: brand.payment_terms || '', cancellation: brand.cancellation || '',
    currency: 'INR', rate: 1, price_mode: 'per_person', discount: 0, gst_mode: 'extra', gst_pct: s.gst_pct, tcs_pct: s.tcs_pct,
    show: { price: true, breakup: true, hotels: true, flights: true, terms: true, bank: false, dayArt: true },
  }
}

export function buildFromDestination(key: string, nights: number, brand: Partial<Brand>, s: Settings): ItineraryDoc {
  const t = DESTINATIONS.find((d) => d.key === key)!, doc = emptyDoc(brand, s)
  nights = Math.max(1, Math.min(21, Math.round(nights) || t.nights))
  const mid = t.days.slice(0, nights - 1).map(toDay)
  while (mid.length < nights - 1) {
    const city = mid[mid.length - 1]?.city || t.arrive[1]
    mid.push(newDay({ title: `A free day in ${city}`, city, stay: city, text: 'Nothing is planned for this day. Tell us if you would like a tour added.', activities: ['Day at leisure'], meals: { b: true, l: false, d: false } }))
  }
  // A shorter trip than planned must not promise what its days leave out.
  const all = [t.arrive, ...t.days], words = (x: string) => (x.toLowerCase().match(/[\p{L}]{4,}/gu) || []), fit = (h: string, d: D) => { const text = d.slice(0, 4).flat().join(' ').toLowerCase(); return words(h).filter((w) => text.includes(w.replace(/s$/, ''))).length }
  const has = all.slice(0, nights), highlights = t.highlights.filter((h) => Math.max(...has.map((d) => fit(h, d))) >= Math.max(...all.map((d) => fit(h, d)))), short = nights < t.nights
  const lastCity = mid[mid.length - 1]?.city || t.arrive[1]
  const days = [toDay(t.arrive), ...mid, newDay({ title: 'Journey home', city: lastCity, text: t.leave, activities: ['Hotel check-out', 'Departure transfer'], meals: { b: true, l: false, d: false } })]
  return {
    ...doc, title: `${t.name}, ${nights} nights`, subtitle: short ? '' : t.tagline, destination: t.name, scene: t.scene, nights, international: t.international,
    intro: short ? '' : t.intro, highlights, days, options: [{ ...doc.options[0], hotels: staysFrom(days) }],
    inclusions: [...BASE_INC, ...(t.inc || []).filter((x) => !short || !/houseboat|paris/i.test(x) || has.flat(2).join(' ').toLowerCase().includes(/houseboat/i.test(x) ? 'houseboat' : 'paris'))], exclusions: [...BASE_EXC, ...(t.exc || [])], notes: [...(t.notes || [])],
  }
}

const REGION_KEYS: Record<string, string[]> = {
  Asia: ['bali', 'thailand', 'phuket-krabi', 'singapore', 'malaysia', 'maldives', 'vietnam', 'cambodia', 'philippines', 'sri-lanka', 'nepal', 'bhutan', 'japan', 'south-korea', 'hong-kong', 'china', 'azerbaijan', 'georgia', 'kazakhstan', 'uzbekistan'],
  'Middle East and Africa': ['dubai', 'oman', 'qatar', 'jordan', 'egypt', 'kenya', 'tanzania', 'south-africa', 'mauritius', 'seychelles'],
  'Americas and Pacific': ['usa-east', 'usa-west', 'canada', 'australia', 'new-zealand'],
}
export const REGIONS = ['India', 'Asia', 'Middle East and Africa', 'Europe', 'Americas and Pacific']
export const regionOf = (d: Destination) => !d.international ? 'India' : Object.keys(REGION_KEYS).find((r) => REGION_KEYS[r].includes(d.key)) || 'Europe'
