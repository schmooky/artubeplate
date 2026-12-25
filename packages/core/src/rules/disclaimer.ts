// The malfunction disclaimer of the game rules, in every language the HUD has.
//
// Artube's TRC ("Disclaimer Availability"): the rules include the malfunction disclaimer, and
// "if multiple languages are supported, the disclaimer is translated and displayed in each
// language". The languages are the kit's (`KIT_LANGUAGES`: the 18 of open-slot-ui's `LOCALE_LABELS`
// and nine more of India and Pakistan); tests/rules-disclaimer.test.ts fails when either list
// grows past this table.
//
// Every text says the same four things, in this order, and nothing else:
//   1. a malfunction voids all pays and plays;
//   2. the expected return to player (RTP) is the theoretical long-term average over a very large
//      number of rounds;
//   3. every round's outcome is determined by the game server when the round is played, and the
//      animations only show that result;
//   4. if the connection drops during a round, the round is completed on the server and its
//      result is shown when the player returns.
// `createArtubeGame` shows a translation only where the game has that language (`messages` for
// it; `shownLanguage` in game/spec.ts): an English-only game keeps the English text whatever
// `?lng=` says, as Artube's TRC asks ("English is used by default").
// The translations were written with the kit and have NOT been checked by a native speaker or a
// lawyer: have each one reviewed before a release in that language, and replace it with the
// operator's own wording where one is required (`buildSlotRules({ disclaimer })`).

/** The standard platform disclaimer in English (a `legal` block). Replace with the operator's if required. */
export const ARTUBE_DISCLAIMER =
  'Malfunction voids all pays and plays. The expected return to player (RTP) is the theoretical long-term average over a very large number of rounds. ' +
  'Every round outcome is determined by the game server when the round is played; the animations only show that result. ' +
  'If the connection drops during a round, the round is completed on the server and its result is shown when you return.';

/** The disclaimer by language code (ISO 639-1, lower case). English is `ARTUBE_DISCLAIMER`. */
export const ARTUBE_DISCLAIMERS: Readonly<Record<string, string>> = {
  en: ARTUBE_DISCLAIMER,
  es:
    'Un mal funcionamiento anula todos los pagos y todas las jugadas. El retorno al jugador (RTP) esperado es el promedio teórico a largo plazo sobre un número muy grande de rondas. ' +
    'El resultado de cada ronda lo determina el servidor del juego en el momento en que se juega la ronda; las animaciones solo muestran ese resultado. ' +
    'Si la conexión se interrumpe durante una ronda, la ronda se completa en el servidor y su resultado se muestra cuando vuelves.',
  pt:
    'Um mau funcionamento anula todos os pagamentos e todas as jogadas. O retorno ao jogador (RTP) esperado é a média teórica de longo prazo sobre um número muito grande de rodadas. ' +
    'O resultado de cada rodada é determinado pelo servidor do jogo no momento em que a rodada é jogada; as animações apenas mostram esse resultado. ' +
    'Se a conexão cair durante uma rodada, a rodada é concluída no servidor e o resultado é mostrado quando você voltar.',
  de:
    'Eine Fehlfunktion macht alle Gewinne und Spiele ungültig. Die erwartete Auszahlungsquote (RTP) ist der theoretische langfristige Durchschnitt über eine sehr große Anzahl von Runden. ' +
    'Das Ergebnis jeder Runde wird vom Spielserver in dem Moment bestimmt, in dem die Runde gespielt wird; die Animationen zeigen dieses Ergebnis nur an. ' +
    'Wenn die Verbindung während einer Runde abbricht, wird die Runde auf dem Server zu Ende gespielt und ihr Ergebnis wird angezeigt, wenn Sie zurückkehren.',
  fr:
    'Tout dysfonctionnement annule tous les paiements et toutes les parties. Le taux de retour au joueur (RTP) attendu est la moyenne théorique à long terme sur un très grand nombre de tours. ' +
    "Le résultat de chaque tour est déterminé par le serveur du jeu au moment où le tour est joué ; les animations ne font qu'afficher ce résultat. " +
    'Si la connexion est interrompue pendant un tour, le tour est terminé sur le serveur et son résultat est affiché à votre retour.',
  ru:
    'Неисправность аннулирует все выплаты и все игры. Ожидаемый возврат игроку (RTP) является теоретическим долгосрочным средним значением за очень большое число раундов. ' +
    'Результат каждого раунда определяется игровым сервером в момент, когда раунд сыгран; анимация только показывает этот результат. ' +
    'Если соединение прервётся во время раунда, раунд завершится на сервере, а его результат будет показан, когда вы вернётесь.',
  tr:
    'Arıza, tüm ödemeleri ve oyunları geçersiz kılar. Beklenen oyuncuya dönüş oranı (RTP), çok büyük sayıda tur üzerinden hesaplanan teorik uzun vadeli ortalamadır. ' +
    'Her turun sonucu, tur oynandığı anda oyun sunucusu tarafından belirlenir; animasyonlar yalnızca bu sonucu gösterir. ' +
    'Bir tur sırasında bağlantı kesilirse tur sunucuda tamamlanır ve sonucu geri döndüğünüzde gösterilir.',
  zh:
    '故障将使所有赔付和游戏作废。预期玩家回报率（RTP）是在极大量局数上的理论长期平均值。' +
    '每一局的结果在该局进行时由游戏服务器决定；动画仅展示该结果。' +
    '如果在一局进行中连接中断，该局将在服务器上完成，并在您返回时显示其结果。',
  ja:
    '誤作動が発生した場合、すべての配当とプレイは無効となります。期待還元率（RTP）は、非常に多くのラウンドにわたる理論上の長期平均値です。' +
    '各ラウンドの結果は、ラウンドがプレイされた時点でゲームサーバーによって決定され、アニメーションはその結果を表示するだけです。' +
    'ラウンド中に接続が切れた場合、ラウンドはサーバー上で完了し、戻ったときにその結果が表示されます。',
  ar:
    'أي عطل يُبطل جميع المدفوعات وجميع اللعبات. نسبة العائد المتوقع للاعب (RTP) هي المتوسط النظري على المدى الطويل لعدد كبير جدًا من الجولات. ' +
    'تُحدَّد نتيجة كل جولة من قِبل خادم اللعبة عند لعب الجولة، والرسوم المتحركة تعرض تلك النتيجة فقط. ' +
    'إذا انقطع الاتصال أثناء جولة، تُستكمل الجولة على الخادم وتُعرض نتيجتها عند عودتك.',
  pl:
    'Awaria unieważnia wszystkie wypłaty i gry. Oczekiwany zwrot dla gracza (RTP) to teoretyczna długoterminowa średnia z bardzo dużej liczby rund. ' +
    'Wynik każdej rundy jest ustalany przez serwer gry w chwili rozegrania rundy; animacje jedynie pokazują ten wynik. ' +
    'Jeśli połączenie zostanie przerwane w trakcie rundy, runda zostanie dokończona na serwerze, a jej wynik zostanie pokazany po powrocie do gry.',
  ko:
    '오작동 시 모든 지급과 플레이는 무효가 됩니다. 예상 플레이어 환수율(RTP)은 매우 많은 라운드에 걸친 이론상의 장기 평균입니다. ' +
    '각 라운드의 결과는 라운드가 플레이되는 시점에 게임 서버에서 결정되며, 애니메이션은 그 결과를 보여 줄 뿐입니다. ' +
    '라운드 도중 연결이 끊기면 라운드는 서버에서 완료되며, 돌아오면 그 결과가 표시됩니다.',
  hi:
    'खराबी होने पर सभी भुगतान और सभी खेल रद्द हो जाते हैं। अपेक्षित रिटर्न टू प्लेयर (RTP) बहुत बड़ी संख्या में राउंड पर आधारित सैद्धांतिक दीर्घकालिक औसत है। ' +
    'हर राउंड का परिणाम राउंड खेले जाने के समय गेम सर्वर द्वारा तय किया जाता है; एनिमेशन केवल वही परिणाम दिखाते हैं। ' +
    'यदि किसी राउंड के दौरान कनेक्शन टूट जाता है, तो राउंड सर्वर पर पूरा किया जाता है और आपके लौटने पर उसका परिणाम दिखाया जाता है।',
  id:
    'Malafungsi membatalkan semua pembayaran dan permainan. Tingkat pengembalian kepada pemain (RTP) yang diharapkan adalah rata-rata teoretis jangka panjang atas jumlah putaran yang sangat besar. ' +
    'Hasil setiap putaran ditentukan oleh server game saat putaran dimainkan; animasi hanya menampilkan hasil tersebut. ' +
    'Jika koneksi terputus saat putaran berlangsung, putaran diselesaikan di server dan hasilnya ditampilkan saat Anda kembali.',
  vi:
    'Sự cố trục trặc làm vô hiệu mọi khoản trả thưởng và mọi lượt chơi. Tỷ lệ trả thưởng cho người chơi (RTP) kỳ vọng là mức trung bình lý thuyết dài hạn trên một số lượng vòng chơi rất lớn. ' +
    'Kết quả của mỗi vòng do máy chủ trò chơi quyết định tại thời điểm vòng đó được chơi; các hoạt ảnh chỉ hiển thị kết quả đó. ' +
    'Nếu kết nối bị ngắt trong một vòng, vòng đó sẽ được hoàn tất trên máy chủ và kết quả sẽ được hiển thị khi bạn quay lại.',
  fi:
    'Toimintahäiriö mitätöi kaikki voitot ja pelit. Odotettu palautusprosentti (RTP) on teoreettinen pitkän aikavälin keskiarvo hyvin suurella määrällä kierroksia. ' +
    'Pelipalvelin määrittää jokaisen kierroksen tuloksen sillä hetkellä, kun kierros pelataan; animaatiot ainoastaan näyttävät tämän tuloksen. ' +
    'Jos yhteys katkeaa kierroksen aikana, kierros pelataan loppuun palvelimella ja sen tulos näytetään, kun palaat.',
  it:
    'Un malfunzionamento annulla tutte le vincite e tutte le giocate. Il ritorno al giocatore (RTP) atteso è la media teorica di lungo periodo su un numero molto elevato di round. ' +
    'Il risultato di ogni round è determinato dal server di gioco nel momento in cui il round viene giocato; le animazioni si limitano a mostrare quel risultato. ' +
    'Se la connessione si interrompe durante un round, il round viene completato sul server e il suo risultato viene mostrato al tuo ritorno.',
  nl:
    'Een storing maakt alle uitbetalingen en spellen ongeldig. Het verwachte uitkeringspercentage (RTP) is het theoretische langetermijngemiddelde over een zeer groot aantal rondes. ' +
    'De uitkomst van elke ronde wordt bepaald door de gameserver op het moment dat de ronde wordt gespeeld; de animaties tonen alleen dat resultaat. ' +
    'Als de verbinding tijdens een ronde wegvalt, wordt de ronde op de server afgemaakt en wordt het resultaat getoond wanneer je terugkeert.',
  bn:
    'ত্রুটি ঘটলে সব পেআউট এবং সব খেলা বাতিল হয়ে যায়। প্রত্যাশিত রিটার্ন টু প্লেয়ার (RTP) হলো খুব বড় সংখ্যক রাউন্ডের ওপর তাত্ত্বিক দীর্ঘমেয়াদি গড়। ' +
    'প্রতিটি রাউন্ডের ফলাফল রাউন্ড খেলার সময় গেম সার্ভার ঠিক করে; অ্যানিমেশন শুধু সেই ফলাফল দেখায়। ' +
    'রাউন্ড চলাকালীন সংযোগ বিচ্ছিন্ন হলে রাউন্ডটি সার্ভারে সম্পূর্ণ হয় এবং আপনি ফিরে এলে তার ফলাফল দেখানো হয়।',
  ta:
    'கோளாறு ஏற்பட்டால் எல்லா பேஅவுட்களும் எல்லா ஆட்டங்களும் செல்லாததாகும். எதிர்பார்க்கப்படும் ரிட்டர்ன் டு பிளேயர் (RTP) என்பது மிக அதிக எண்ணிக்கையிலான ரவுண்டுகளின் கோட்பாட்டு நீண்டகால சராசரி ஆகும். ' +
    'ஒவ்வொரு ரவுண்டின் முடிவும் அந்த ரவுண்ட் விளையாடப்படும்போது கேம் சர்வரால் தீர்மானிக்கப்படுகிறது; அனிமேஷன்கள் அந்த முடிவை மட்டுமே காட்டுகின்றன. ' +
    'ஒரு ரவுண்டின்போது இணைப்பு துண்டிக்கப்பட்டால், அந்த ரவுண்ட் சர்வரில் நிறைவு செய்யப்பட்டு, நீங்கள் திரும்பும்போது அதன் முடிவு காட்டப்படும்.',
  te:
    'లోపం తలెత్తితే అన్ని పేఅవుట్‌లు, అన్ని ఆటలు రద్దవుతాయి. అంచనా వేసిన రిటర్న్ టు ప్లేయర్ (RTP) అనేది చాలా ఎక్కువ సంఖ్యలో రౌండ్లపై సైద్ధాంతిక దీర్ఘకాలిక సగటు. ' +
    'ప్రతి రౌండ్ ఫలితాన్ని ఆ రౌండ్ ఆడినప్పుడు గేమ్ సర్వర్ నిర్ణయిస్తుంది; యానిమేషన్లు ఆ ఫలితాన్ని మాత్రమే చూపిస్తాయి. ' +
    'రౌండ్ మధ్యలో కనెక్షన్ తెగిపోతే, ఆ రౌండ్ సర్వర్‌లో పూర్తవుతుంది మరియు మీరు తిరిగి వచ్చినప్పుడు దాని ఫలితం చూపబడుతుంది.',
  mr:
    'बिघाड झाल्यास सर्व पेआउट आणि सर्व खेळ रद्द होतात. अपेक्षित रिटर्न टू प्लेयर (RTP) म्हणजे खूप मोठ्या संख्येच्या राउंडवरील सैद्धांतिक दीर्घकालीन सरासरी. ' +
    'प्रत्येक राउंडचा निकाल तो राउंड खेळला जातो तेव्हा गेम सर्व्हर ठरवतो; अ‍ॅनिमेशन फक्त तो निकाल दाखवतात. ' +
    'राउंड दरम्यान कनेक्शन तुटल्यास तो राउंड सर्व्हरवर पूर्ण केला जातो आणि तुम्ही परत आल्यावर त्याचा निकाल दाखवला जातो.',
  gu:
    'ખામી સર્જાય તો બધા પેઆઉટ અને બધી રમત રદ થાય છે. અપેક્ષિત રિટર્ન ટુ પ્લેયર (RTP) એ ખૂબ મોટી સંખ્યાના રાઉન્ડ પરની સૈદ્ધાંતિક લાંબા ગાળાની સરેરાશ છે. ' +
    'દરેક રાઉન્ડનું પરિણામ રાઉન્ડ રમાય ત્યારે ગેમ સર્વર નક્કી કરે છે; એનિમેશન ફક્ત તે પરિણામ બતાવે છે. ' +
    'રાઉન્ડ દરમિયાન કનેક્શન તૂટી જાય તો રાઉન્ડ સર્વર પર પૂરો કરવામાં આવે છે અને તમે પાછા આવો ત્યારે તેનું પરિણામ બતાવવામાં આવે છે.',
  kn:
    'ದೋಷ ಉಂಟಾದರೆ ಎಲ್ಲಾ ಪೇಔಟ್‌ಗಳು ಮತ್ತು ಎಲ್ಲಾ ಆಟಗಳು ರದ್ದಾಗುತ್ತವೆ. ನಿರೀಕ್ಷಿತ ರಿಟರ್ನ್ ಟು ಪ್ಲೇಯರ್ (RTP) ಎಂಬುದು ತುಂಬಾ ದೊಡ್ಡ ಸಂಖ್ಯೆಯ ರೌಂಡ್‌ಗಳ ಮೇಲಿನ ಸೈದ್ಧಾಂತಿಕ ದೀರ್ಘಾವಧಿಯ ಸರಾಸರಿ. ' +
    'ಪ್ರತಿ ರೌಂಡ್‌ನ ಫಲಿತಾಂಶವನ್ನು ಆ ರೌಂಡ್ ಆಡಿದಾಗ ಗೇಮ್ ಸರ್ವರ್ ನಿರ್ಧರಿಸುತ್ತದೆ; ಅನಿಮೇಷನ್‌ಗಳು ಆ ಫಲಿತಾಂಶವನ್ನು ಮಾತ್ರ ತೋರಿಸುತ್ತವೆ. ' +
    'ರೌಂಡ್ ನಡುವೆ ಸಂಪರ್ಕ ಕಡಿದರೆ, ಆ ರೌಂಡ್ ಸರ್ವರ್‌ನಲ್ಲಿ ಪೂರ್ಣಗೊಳ್ಳುತ್ತದೆ ಮತ್ತು ನೀವು ಮರಳಿದಾಗ ಅದರ ಫಲಿತಾಂಶವನ್ನು ತೋರಿಸಲಾಗುತ್ತದೆ.',
  ml:
    'തകരാർ സംഭവിച്ചാൽ എല്ലാ പേഔട്ടുകളും എല്ലാ കളികളും അസാധുവാകും. പ്രതീക്ഷിക്കുന്ന റിട്ടേൺ ടു പ്ലെയർ (RTP) എന്നത് വളരെ വലിയ എണ്ണം റൗണ്ടുകളിലെ സൈദ്ധാന്തിക ദീർഘകാല ശരാശരിയാണ്. ' +
    'ഓരോ റൗണ്ടിന്റെയും ഫലം ആ റൗണ്ട് കളിക്കുമ്പോൾ ഗെയിം സെർവർ നിശ്ചയിക്കുന്നു; ആനിമേഷനുകൾ ആ ഫലം കാണിക്കുക മാത്രമാണ് ചെയ്യുന്നത്. ' +
    'ഒരു റൗണ്ടിനിടയിൽ കണക്ഷൻ നഷ്ടപ്പെട്ടാൽ, ആ റൗണ്ട് സെർവറിൽ പൂർത്തിയാക്കുകയും നിങ്ങൾ തിരികെ വരുമ്പോൾ അതിന്റെ ഫലം കാണിക്കുകയും ചെയ്യും.',
  pa:
    'ਖਰਾਬੀ ਹੋਣ ਤੇ ਸਾਰੇ ਪੇਆਊਟ ਅਤੇ ਸਾਰੀਆਂ ਖੇਡਾਂ ਰੱਦ ਹੋ ਜਾਂਦੀਆਂ ਹਨ। ਉਮੀਦ ਕੀਤਾ ਰਿਟਰਨ ਟੂ ਪਲੇਅਰ (RTP) ਬਹੁਤ ਵੱਡੀ ਗਿਣਤੀ ਦੇ ਰਾਊਂਡਾਂ ਉੱਤੇ ਸਿਧਾਂਤਕ ਲੰਬੇ ਸਮੇਂ ਦੀ ਔਸਤ ਹੈ। ' +
    'ਹਰ ਰਾਊਂਡ ਦਾ ਨਤੀਜਾ ਰਾਊਂਡ ਖੇਡੇ ਜਾਣ ਵੇਲੇ ਗੇਮ ਸਰਵਰ ਤੈਅ ਕਰਦਾ ਹੈ; ਐਨੀਮੇਸ਼ਨ ਸਿਰਫ਼ ਉਹੀ ਨਤੀਜਾ ਦਿਖਾਉਂਦੀ ਹੈ। ' +
    'ਜੇ ਰਾਊਂਡ ਦੌਰਾਨ ਕਨੈਕਸ਼ਨ ਟੁੱਟ ਜਾਵੇ, ਤਾਂ ਰਾਊਂਡ ਸਰਵਰ ਤੇ ਪੂਰਾ ਕੀਤਾ ਜਾਂਦਾ ਹੈ ਅਤੇ ਤੁਹਾਡੇ ਵਾਪਸ ਆਉਣ ਤੇ ਉਸਦਾ ਨਤੀਜਾ ਦਿਖਾਇਆ ਜਾਂਦਾ ਹੈ।',
  ur:
    'خرابی کی صورت میں تمام ادائیگیاں اور تمام کھیل منسوخ ہو جاتے ہیں۔ متوقع ریٹرن ٹو پلیئر (RTP) بہت بڑی تعداد کے راؤنڈز پر نظریاتی طویل مدتی اوسط ہے۔ ' +
    'ہر راؤنڈ کا نتیجہ راؤنڈ کھیلے جانے کے وقت گیم سرور طے کرتا ہے؛ اینیمیشن صرف وہی نتیجہ دکھاتی ہیں۔ ' +
    'اگر راؤنڈ کے دوران کنکشن ٹوٹ جائے تو راؤنڈ سرور پر مکمل کیا جاتا ہے اور آپ کے واپس آنے پر اس کا نتیجہ دکھایا جاتا ہے۔',
};

/**
 * The disclaimer for a language: `pt`, `pt-BR` and `PT_br` all give the Portuguese text. A
 * language the table does not have falls back to English.
 */
export function disclaimerFor(language?: string | null): string {
  const code = (language ?? 'en').trim().toLowerCase().split(/[-_]/)[0] ?? 'en';
  return ARTUBE_DISCLAIMERS[code] ?? ARTUBE_DISCLAIMER;
}
