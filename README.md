# Trading Lab

Web app statica di analisi tecnica e **paper trading**. Non invia ordini reali e non è consulenza finanziaria.

## Avvio in locale

Serve Node.js 22.12 o successivo.

```bash
npm install
npm run dev      # apri l'indirizzo mostrato, di solito http://localhost:5173
npm test         # controlla i calcoli
npm run build    # crea la versione di produzione in dist/
```

## Pubblicazione su GitHub Pages

1. Crea un repository **vuoto** su GitHub, per esempio `trading-lab`.
2. In **Settings > Pages**, alla voce **Source**, scegli **GitHub Actions**.
3. Dalla cartella del progetto:

```bash
git init -b main
git add .
git commit -m "Trading Lab"
git remote add origin https://github.com/TUO-UTENTE/trading-lab.git
git push -u origin main
```

Il workflow esegue i test, compila e pubblica su `https://TUO-UTENTE.github.io/trading-lab/`.
Se il primo deploy fallisce perché Pages non era ancora attivo, attivalo e rilancia il workflow dalla scheda **Actions**.

Con un account gratuito GitHub Pages richiede un repository pubblico. Nel codice non ci sono chiavi, capitale o trade:
restano solo nel tuo browser.

## Dati

| Mercato | Fonte | Se non disponibile |
| --- | --- | --- |
| Crypto | API pubblica Binance, aggiornata ogni 60 secondi | Errore visibile, nessun segnale |
| Azioni, ETF, oro | CSV caricato, altrimenti Twelve Data con la tua chiave, aggiornata ogni 15 minuti (di più oltre 7 strumenti, per restare nel piano gratuito) | Senza chiave e CSV: banner **MODALITÀ DEMO** |

- L'aggiornamento automatico funziona solo con l'app aperta e in primo piano. I CSV non si aggiornano da soli.
- Un errore di una fonte reale non viene mai coperto con dati demo.
- Le serie demo partono da 100, così non si confondono con prezzi veri.
- Il CSV richiede data, apertura, massimo, minimo e chiusura. Il volume è facoltativo. Vengono conservate le ultime 3000 candele.
- Alpha Vantage non è inclusa: la chiave gratuita restituisce solo 100 candele, insufficienti per la EMA200.
- La API key è salvata in chiaro nel `localStorage`, leggibile da ogni altra pagina pubblicata sotto `TUO-UTENTE.github.io`.

## Regole della strategia

Calcolate solo su candele chiuse. Per SHORT valgono le condizioni speculari.

| Regola (LONG) | Peso | Obbligatoria |
| --- | --- | --- |
| Chiusura sopra EMA200 | 25 | sì |
| EMA20 sopra EMA50 | 20 | sì |
| EMA50 sopra EMA200 | 10 | no |
| Innesco: chiusura oltre il massimo delle 20 candele precedenti, oppure pullback su EMA20 | 20 | sì |
| RSI(14) tra 50 e 70 (SHORT: 30-50) | 15 | no |
| Volume almeno 1,2 volte la media a 20 candele | 10 | no |

Se la fonte non dà volumi, la regola è esclusa e il punteggio è ricalcolato su 100.
Il segnale scatta con tutte le regole obbligatorie e il punteggio minimo impostato (70).

- **Ingresso:** a mercato sul breakout; ordine limite sulla EMA20 sul pullback, valido 3 candele.
- **Stop:** ATR(14) x moltiplicatore, oppure ultimo swing.
- **Target:** TP1 a 1,5R chiude metà e sposta lo stop a breakeven; TP2 a 2,5R chiude il resto.

## Ipotesi della simulazione

- Backtest: il segnale nasce a fine candela, l'ordine parte dalla successiva. Una posizione alla volta.
- Se stop e target sono nella stessa candela conta lo stop. Con un gap si esce al prezzo di apertura.
- Il breakeven è il prezzo di ingresso: le commissioni restano a carico.
- Commissioni e slippage inclusi; tasse, spread e costi degli short esclusi.
- Il paper trading si aggiorna solo ad app aperta e recupera le candele perse alla riapertura.
- I risultati in un'altra valuta usano il cambio fissato all'apertura del trade.

## Struttura

```
src/
  engine/      indicatori, strategia, rischio, simulatore, backtest, paper trading, test
  services/    Binance, Twelve Data, CSV, demo, localStorage
  components/  interfaccia
```
