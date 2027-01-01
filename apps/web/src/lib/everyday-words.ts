/**
 * Words people use when they ask about money, in the app's languages and in English letters. Some are names too ("Will", "May"),
 * and some only sound like one ("నెల" and Neela, "many" and Mani), so on its own such a word is not taken for a person.
 */
const words = `
a about after again all also am an and any april are as ask at august balance bank be before bill borrow borrowed by call can cash chance
change close collect collected come could date day days december did do does due each emi end ever every february find first five for four
friday from gave get give given go gold got grace grant had has have he her him his home how hundred i if in interest is it its january july
june just keep kept know last late least lend lent less let loan loans long look made make many march mark may me mean monday money month
monthly months more most much my need never new next no not november now october of off on one only or other our out over owe owed own paid
pay pays payment penny percent person principal profit put rate receive received record repay rich rose said saturday save say see september
she should show since so some still sum summer sunday take tell ten than that the their them then there these they this thousand three
thursday till time to today tomorrow total tuesday two until up us vaddi very want was we wednesday week were what when where which who whom
why will with without won would year years yes yesterday yet you your zero
naku nenu naa na nuvvu enta entha enni evaru evariki eppudu ela ee ii aa nela nelaku nelalu ravali raavali vastundi vachindi kattali katta ivvali
ivvala icha ichanu ichadu ichindi icharu ichharu appu asalu ippudu inka undi unna unnaru cheppu chudu mottam baki roju rojulu repu ninna banku
dabbu velu vela laksha lakshalu koti kotlu mana manaki sare emi em kani mari labham teda
mujhe mera mere meri main kitna kitne kitni kaun kisne kab kya byaj sood hai hain nahi nahin diya diye dena lena paisa paise mahina mahine aaj
kal das sau hazaar hazar lakh lac crore karod se ko ka ki ke ne aur abhi kul udhaar udhar karz par tak hum
నాకు నేను నా నువ్వు మన మనకు మనకి ఎంత ఎన్ని ఎవరు ఎవరికి ఎప్పుడు ఎలా ఏమి ఏం ఈ ఆ నెల నెలకు నెలకి నెలలు నెలల నెలలో వడ్డీ వడ్డీకి వడ్డీలు రావాలి వస్తుంది వచ్చింది వచ్చాయి
కట్టాలి కట్టాను కట్టాడు ఇవ్వాలి ఇవ్వలేదు ఇచ్చాను ఇచ్చాడు ఇచ్చింది ఇచ్చారు ఇస్తే అప్పు అప్పులు అప్పుల అసలు ఇప్పుడు ఇంకా ఉంది ఉన్నాయి ఉన్నారు మొత్తం బాకీ రోజు రోజులు రోజుల రేపు నిన్న నేడు ఈరోజు
బ్యాంకు బ్యాంక్ బ్యాంకుకు డబ్బు డబ్బులు వంద వందలు వెయ్యి వేలు వేల లక్ష లక్షలు లక్షల కోటి కోట్లు ఒక ఒకటి రెండు మూడు నాలుగు ఐదు ఆరు పది సున్నా లాభం తేడా ఎక్కువ తక్కువ సరే కానీ మరి తర్వాత లోపు వరకు
బంగారం ఇల్లు సోమవారం మంగళవారం బుధవారం గురువారం శుక్రవారం శనివారం ఆదివారం రవివారం
मुझे मेरा मेरे मेरी मैं मैंने हम कितना कितने कितनी कौन किसने किसका कब क्या इस उस महीना महीने महीनों ब्याज सूद है हैं था थे नहीं दिया दिए दिये दी दूँ देना देने लेना पैसा पैसे बैंक कर्ज कर्ज़ उधार मूलधन आज कल
सौ हजार हज़ार लाख करोड़ एक दो तीन चार पाँच पांच दस कुल बाकी अभी और से को का की के ने पर में तक शून्य फायदा फ़ायदा अंतर ज्यादा ज़्यादा कम सोना घर
सोमवार मंगलवार बुधवार गुरुवार शुक्रवार शनिवार रविवार`
export const everydayWords = new Set(words.normalize().trim().split(/\s+/))
