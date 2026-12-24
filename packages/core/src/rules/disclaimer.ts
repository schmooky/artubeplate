// The malfunction disclaimer of the game rules, in every language the HUD has.
//
// Artube's TRC ("Disclaimer Availability"): the rules include the malfunction disclaimer, and
// "if multiple languages are supported, the disclaimer is translated and displayed in each
// language". The languages are open-slot-ui's (`LOCALE_LABELS` of `@open-slot-ui/core`, 18 of
// them); tests/rules-disclaimer.test.ts fails when that list grows past this table.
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
};

/**
 * The disclaimer for a language: `pt`, `pt-BR` and `PT_br` all give the Portuguese text. A
 * language the table does not have falls back to English.
 */
export function disclaimerFor(language?: string | null): string {
  const code = (language ?? 'en').trim().toLowerCase().split(/[-_]/)[0] ?? 'en';
  return ARTUBE_DISCLAIMERS[code] ?? ARTUBE_DISCLAIMER;
}
