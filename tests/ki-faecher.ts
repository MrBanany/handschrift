// 30 more whole homework answers, school year 5 to 13, all subjects, as ChatGPT and Gemini write them today. Used by faecher.test.ts.
// The names say subject and year. Written for this test, no real person's text.
const F = '```';
export const FAECHER: Record<string, string> = {
  mathe5_einheiten: String.raw`**a)** $3\,\text{km}\ 250\,\text{m} = 3250\,\text{m}$
**b)** $4{,}5\,\text{kg} = 4500\,\text{g}$
**c)** $2\,\text{h}\ 15\,\text{min} = 135\,\text{min}$
**d)** $12\,500\,\text{cm}^2 = 1{,}25\,\text{m}^2$`,
  mathe6_gemischte_brueche: String.raw`### Aufgabe 4

$$2\frac{3}{4} + 1\frac{5}{6} = \frac{11}{4} + \frac{11}{6} = \frac{33}{12} + \frac{22}{12} = \frac{55}{12} = 4\frac{7}{12}$$

$$\frac{\frac{3}{5}}{\frac{9}{10}} = \frac{3}{5} : \frac{9}{10} = \frac{\cancel{3}^{1}}{\cancel{5}_{1}} \cdot \frac{\cancel{10}^{2}}{\cancel{9}_{3}} = \frac{2}{3}$$

**Antwort:** Es bleiben $\tfrac{2}{3}$ der Torte übrig, also rund $66{,}\overline{6}\,\%$.`,
  mathe8_gleichungssystem: String.raw`**Einsetzungsverfahren**

$$
\begin{array}{rcl}
\text{I:} & 3x + 2y & = 16 \\
\text{II:} & y & = x - 2
\end{array}
$$

II in I einsetzen:

\begin{align*}
3x + 2(x-2) &= 16 \\
5x - 4 &= 16 && |\, +4 \\
5x &= 20 && |\, :5 \\
x &= 4
\end{align*}

$y = 4 - 2 = 2$

$$\mathbb{L} = \{(4 \mid 2)\}$$`,
  mathe10_trigonometrie: String.raw`**Gegeben:** $\alpha = 35^\circ$, $c = 8{,}4\,\mathrm{cm}$, $\gamma = 90^\circ$

$$\sin(\alpha) = \frac{\text{Gegenkathete}}{\text{Hypotenuse}} = \frac{a}{c}$$

$$a = c \cdot \sin(\alpha) = 8{,}4\,\mathrm{cm} \cdot \sin(35^\circ) \approx \underline{\underline{4{,}82\,\mathrm{cm}}}$$

$$\beta = \arccos\left(\frac{4{,}82}{8{,}4}\right) \approx 55^\circ, \qquad \tan^{-1}(0{,}7) \approx 35^\circ$$`,
  mathe12_partielle_integration: String.raw`**Partielle Integration:** $\int u'(x)\,v(x)\,\mathrm{d}x = u(x)\,v(x) - \int u(x)\,v'(x)\,\mathrm{d}x$

$$\int_{0}^{1} x \cdot e^{2x} \, \mathrm{d}x = \left[ x \cdot \tfrac{1}{2} e^{2x} \right]_{0}^{1} - \int_{0}^{1} \frac{1}{2} e^{2x} \, \mathrm{d}x$$

$$= \frac{1}{2}e^2 - \left[\frac{1}{4}e^{2x}\right]_0^1 = \frac{e^2}{4} + \frac{1}{4} = \boxed{\frac{e^2+1}{4}} \approx 2{,}097$$

Uneigentlich: $\lim\limits_{b \to \infty} \int_1^b \frac{1}{x^2}\,dx = \lim_{b \to \infty}\left(1 - \frac{1}{b}\right) = 1$`,
  mathe12_ebene_abstand: String.raw`## Abstand Punkt–Ebene

$$E: 2x_1 - x_2 + 2x_3 = 9, \quad P(5\,|\,1\,|\,6)$$

$$d(P;E) = \frac{|2 \cdot 5 - 1 \cdot 1 + 2 \cdot 6 - 9|}{\sqrt{2^2 + (-1)^2 + 2^2}} = \frac{|12|}{\sqrt{9}} = 4$$

$$\vec{n} = \vec{u} \times \vec{v} = \begin{pmatrix} 1 \\ 2 \\ 0 \end{pmatrix} \times \begin{pmatrix} 0 \\ 2 \\ 1 \end{pmatrix} = \begin{pmatrix} 2 \\ -1 \\ 2 \end{pmatrix}$$

$$\cos(\varphi) = \frac{\vec{a} \circ \vec{b}}{|\vec{a}| \cdot |\vec{b}|} = \frac{\begin{pmatrix} 1 \\ 0 \\ 1 \end{pmatrix} \circ \begin{pmatrix} 0 \\ 1 \\ 1 \end{pmatrix}}{\sqrt{2} \cdot \sqrt{2}} = \frac{1}{2} \Rightarrow \varphi = 60^\circ$$`,
  mathe12_matrizen: String.raw`**Übergangsmatrix und Gauß-Verfahren**

$$M = \begin{pmatrix} 0{,}8 & 0{,}3 \\ 0{,}2 & 0{,}7 \end{pmatrix}, \quad \vec{v}_0 = \begin{pmatrix} 100 \\ 200 \end{pmatrix}$$

$$\vec{v}_1 = M \cdot \vec{v}_0 = \begin{pmatrix} 0{,}8 \cdot 100 + 0{,}3 \cdot 200 \\ 0{,}2 \cdot 100 + 0{,}7 \cdot 200 \end{pmatrix} = \begin{pmatrix} 140 \\ 160 \end{pmatrix}$$

$$\left(\begin{array}{ccc|c} 1 & 2 & -1 & 3 \\ 0 & 1 & 4 & 9 \\ 0 & 0 & 2 & 4 \end{array}\right) \begin{matrix} \\ \text{II} - 2 \cdot \text{III} \\ \phantom{x} \end{matrix}$$

$$\det(A) = \begin{vmatrix} 3 & 1 \\ 4 & 2 \end{vmatrix} = 3 \cdot 2 - 1 \cdot 4 = 2, \quad A^{-1} = \frac{1}{2}\begin{pmatrix} 2 & -1 \\ -4 & 3 \end{pmatrix}, \quad A^{T}$$`,
  mathe11_wahrscheinlichkeit: String.raw`### Bedingte Wahrscheinlichkeit

| | $K$ | $\overline{K}$ | $\Sigma$ |
|:---|:---:|:---:|---:|
| $T$ | 0,0095 | 0,0495 | 0,059 |
| $\overline{T}$ | 0,0005 | 0,9405 | 0,941 |
| $\Sigma$ | 0,01 | 0,99 | 1 |

$$P_T(K) = \frac{P(T \cap K)}{P(T)} = \frac{0{,}0095}{0{,}059} \approx 0{,}161 = 16{,}1\,\%$$

$$P(X = 3) = \binom{10}{3} \cdot \left(\frac{1}{6}\right)^3 \cdot \left(\frac{5}{6}\right)^7 \approx 0{,}155$$

$$P(X \geq 1) = 1 - P(X = 0) = 1 - 0{,}9^{n} \overset{!}{\geq} 0{,}95 \quad\Longrightarrow\quad n \geq \frac{\ln(0{,}05)}{\ln(0{,}9)} \approx 28{,}4$$`,
  mathe11_induktion: String.raw`**Behauptung:** Für alle $n \in \mathbb{N}$ gilt: $\displaystyle\sum_{k=1}^{n} k = \frac{n(n+1)}{2}$

**Induktionsanfang** ($n = 1$): $1 = \frac{1 \cdot 2}{2} = 1 \quad \checkmark$

**Induktionsschritt** ($n \to n+1$):

$$\sum_{k=1}^{n+1} k = \underbrace{\sum_{k=1}^{n} k}_{\text{IV}} + (n+1) \overset{\text{IV}}{=} \frac{n(n+1)}{2} + \frac{2(n+1)}{2} = \frac{(n+1)(n+2)}{2} \qquad \blacksquare$$

**Beweis durch Widerspruch:** Angenommen, $\sqrt{2} = \frac{p}{q}$ mit $p, q \in \mathbb{Z}$, $q \neq 0$ und $\operatorname{ggT}(p, q) = 1$. Dann folgt $2q^2 = p^2 \Rightarrow 2 \mid p$. ↯`,
  physik7_dichte: String.raw`**Gegeben:**
- Masse: $m = 540\ \mathrm{g}$
- Volumen: $V = 200\ \mathrm{cm^3}$

**Gesucht:** Dichte $\rho$

**Rechnung:**

$$\rho = \frac{m}{V} = \frac{540\ \mathrm{g}}{200\ \mathrm{cm^3}} = 2{,}7\ \frac{\mathrm{g}}{\mathrm{cm^3}}$$

**Antwortsatz:** Der Körper hat eine Dichte von $2{,}7\ \mathrm{g/cm^3}$ und besteht vermutlich aus Aluminium.`,
  physik12_zehnerpotenzen: String.raw`Geg.: $\lambda = 589\,\mathrm{nm} = 5{,}89 \times 10^{-7}\,\mathrm{m}$; $h = 6{,}626 \cdot 10^{-34}\,\mathrm{J\,s}$; $c = 3{,}00 \cdot 10^{8}\,\mathrm{m\,s^{-1}}$

Ges.: $E_{\text{Ph}}$ in eV

$$E_{\text{Ph}} = h \cdot f = \frac{h \cdot c}{\lambda} = \frac{6{,}626 \cdot 10^{-34}\,\mathrm{Js} \cdot 3{,}00 \cdot 10^{8}\,\frac{\mathrm{m}}{\mathrm{s}}}{5{,}89 \cdot 10^{-7}\,\mathrm{m}} \approx 3{,}37 \cdot 10^{-19}\,\mathrm{J}$$

$$E_{\text{Ph}} = \frac{3{,}37 \cdot 10^{-19}}{1{,}602 \cdot 10^{-19}}\,\mathrm{eV} \approx 2{,}11\,\mathrm{eV}$$

$F_{\text{C}} = \dfrac{1}{4\pi\varepsilon_0} \cdot \dfrac{|q_1 \cdot q_2|}{r^2}$, $R_{\text{ges}} = \left(\frac{1}{R_1} + \frac{1}{R_2}\right)^{-1} = 120\,\Omega$, $C = 47\,\mu\mathrm{F}$, $\dot{x}(t) = -\hat{x}\,\omega\sin(\omega t)$`,
  physik9_strom_unicode: `Gegeben: U = 230 V, P = 2,3 kW = 2300 W
Gesucht: I, R, W (in kWh)

I = P / U = 2300 W / 230 V = 10 A
R = U / I = 230 V / 10 A = 23 Ω
W = P · t = 2,3 kW · 1,5 h = 3,45 kWh ≈ 1,24 × 10^7 J

➡️ Die Kosten betragen 3,45 kWh × 0,35 €/kWh ≈ 1,21 €.`,
  chemie9_neutralisation: String.raw`**1. Dissoziation**

$$\mathrm{H_2SO_4 + 2\,H_2O \rightarrow 2\,H_3O^+ + SO_4^{2-}}$$

**2. Neutralisation**

$$\mathrm{H_2SO_4\,(aq) + 2\,NaOH\,(aq) \longrightarrow Na_2SO_4\,(aq) + 2\,H_2O\,(l)} \qquad \Delta H < 0$$

**3. Fällung:** $\ce{Ag+ (aq) + Cl- (aq) -> AgCl (s) v}$

**4. Gleichgewicht:** $\ce{N2 + 3 H2 <=>[Kat.][450 °C] 2 NH3}$

Die Oxonium-Ionen (H₃O⁺) reagieren mit den Hydroxid-Ionen (OH⁻) zu Wasser.`,
  chemie10_oxidationszahlen: String.raw`**Oxidationszahlen bestimmen:**

$$\overset{+7}{\mathrm{Mn}}\overset{-2}{\mathrm{O}}_4^{-} + 8\,\mathrm{H}^{+} + 5\,e^{-} \rightarrow \overset{+2}{\mathrm{Mn}}{}^{2+} + 4\,\mathrm{H}_2\mathrm{O}$$

- **Oxidation:** $\stackrel{+II}{\text{Fe}}{}^{2+} \rightarrow \stackrel{+III}{\text{Fe}}{}^{3+} + e^- \quad | \cdot 5$
- **Reduktion:** Mangan von +VII auf +II
- **Gesamt:** $\ce{MnO4- + 8 H+ + 5 Fe^2+ -> Mn^2+ + 4 H2O + 5 Fe^3+}$

| Verbindung | Element | Oxidationszahl |
|---|---|---|
| KMnO₄ | Mn | +VII |
| SO₂ | S | +IV |
| H₂O₂ | O | −I |`,
  chemie11_strukturformeln: `**Ethanol** (Halbstrukturformel): CH₃–CH₂–OH

${F}
    H   H
    |   |
H – C – C – O – H
    |   |
    H   H
${F}

**Ethansäure:** CH₃–COOH, **Ethen:** H₂C=CH₂, **Ethin:** HC≡CH

Veresterung: CH₃COOH + C₂H₅OH ⇌ CH₃COOC₂H₅ + H₂O`,
  chemie12_ph: String.raw`$$\mathrm{pH} = -\log_{10}\left(c(\mathrm{H_3O^+})\right) = -\lg(0{,}01) = 2$$

$$K_S = \frac{c(\ce{H3O+}) \cdot c(\ce{A-})}{c(\ce{HA})} = 1{,}8 \cdot 10^{-5}\,\frac{\text{mol}}{\text{L}}$$

$$n(\ce{CO2}) = \frac{m}{M} = \frac{22\,\text{g}}{44\,\frac{\text{g}}{\text{mol}}} = 0{,}5\,\text{mol} \quad\Rightarrow\quad V = n \cdot V_m = 0{,}5\,\text{mol} \cdot 22{,}4\,\tfrac{\text{L}}{\text{mol}} = 11{,}2\,\text{L}$$

Kernreaktion: $\ce{^{235}_{92}U + ^1_0n -> ^{141}_{56}Ba + ^{92}_{36}Kr + 3 ^1_0n}$ und $^{14}_{6}\mathrm{C} \rightarrow {}^{14}_{7}\mathrm{N} + e^- + \bar{\nu}_e$`,
  bio9_mendel: `## 🌱 Kreuzungsschema (2. Mendelsche Regel)

P-Generation: **Rr** × **Rr**

| ♀ \\ ♂ | R | r |
|:---:|:---:|:---:|
| **R** | RR | Rr |
| **r** | Rr | rr |

- *Genotyp:* RR : Rr : rr = 1 : 2 : 1
- *Phänotyp:* rot : weiß = 3 : 1 (75 % zu 25 %)

> **Merke:** Die F₁-Generation ist *uniform*, die F₂-Generation **spaltet** sich auf.

DNA-Strang: 5'-ATG GCT TAA-3' → mRNA: 5'-AUG GCU UAA-3'`,
  bio12_oekologie: `**1. Definition**
Die *ökologische Potenz* ist die Fähigkeit einer Art, Schwankungen eines Umweltfaktors zu ertragen (z. B. Temperatur: 4 °C – 38 °C).

**2. Lotka-Volterra-Regeln**
   1. Periodische Schwankung
      - Räuber folgt der Beute phasenverschoben
      - Zyklus ca. 9–11 Jahre
   2. Konstanz der Mittelwerte
   3. Störung: Beute erholt sich schneller

**Energiefluss:** Produzenten (100 %) → Primärkonsumenten (~10 %) → Sekundärkonsumenten (~1 %)

ATP-Bilanz: C₆H₁₂O₆ + 6 O₂ → 6 CO₂ + 6 H₂O + ca. 30–32 ATP`,
  deutsch10_gedicht: `## Analyse: „Abschied im Herbst“

**Einleitung:** Das Gedicht besteht aus vier Strophen mit je vier Versen (V. 1–16). Das Reimschema ist ein Kreuzreim [abab], das Metrum ein vierhebiger Jambus (x x́ | x x́ | x x́ | x x́).

**Hauptteil:** Bereits im ersten Vers wird „die müde Stadt“ (V. 1) personifiziert. Die Alliteration „leise Lichter“ (V. 3, Z. 2 f.) wirkt beruhigend; in V. 5 ff. kippt die Stimmung: „Nun geh – und sieh dich nicht mehr um!“ (V. 7/8). Der Ausruf „[…] kein Wort mehr […]“ (V. 12) zeigt Resignation.

| Stilmittel | Beleg | Wirkung |
|---|---|---|
| Personifikation | „die müde Stadt“ (V. 1) | Trostlosigkeit |
| Anapher | „Nun … / Nun …“ (V. 7, 9) | Eindringlichkeit |
| Enjambement | V. 10/11 | Unruhe |

**Schluss:** Zusammenfassend lässt sich sagen, dass das lyrische Ich den Abschied als endgültig erlebt (vgl. V. 13–16).`,
  deutsch7_grammatik: `1. Der Hund (**Subjekt**) gibt (**Prädikat**) dem Mann (**Dativobjekt**) den Ball (**Akkusativobjekt**).
2. ~~Wegen dem Regen~~ → Wegen **des Regens** blieb sie zu Hause.
3. Konjunktiv I: er sagt, er **habe** / sie **seien** …; Konjunktiv II: er **hätte** / sie **wären**
4. das/dass: „Ich weiß, *dass* du kommst.“ – „Das Buch, *das* ich lese, …“

Satzbau: Hauptsatz + Nebensatz = Satzgefüge (HS, NS.)`,
  englisch9_if_clauses: `**Exercise 3 – Conditional Sentences**

1. If it **rains** (rain), we **will stay** (stay) at home. *(Type I)*
2. If I **were** (be) you, I **wouldn't do** (not/do) that. *(Type II)*
3. If she **had studied** (study), she **would've passed** (pass). *(Type III)*

| Type | if-clause | main clause |
|------|-----------|-------------|
| I | simple present | will + infinitive |
| II | simple past | would + infinitive |
| III | past perfect | would have + past participle |

*Example:* "If you don't hurry, you'll miss the 7:45 a.m. bus," Tom's mum said — and he did.`,
  franzoesisch8_passe: `**Exercice 2 : Mets les verbes au passé composé.**

1. Hier, j’**ai mangé** une crêpe à la fraise.
2. Léa **est allée** à l’école ; elle **s’est levée** à 7 h 30.
3. Nous n’**avons** pas **reçu** la lettre de notre sœur aînée.
4. « Où êtes-vous né(e)s ? » – « Nous sommes nés à Besançon, près de la forêt. »

| Infinitif | Participe passé | Auxiliaire |
|---|---|---|
| être | été | avoir |
| naître | né(e) | être |
| connaître | connu | avoir |

*Ça a coûté 12,50 € – c’était très cher, même à Noël !*`,
  spanisch9_verbos: `**Ejercicio 1: Completa con «ser» o «estar».**

1. ¿Dónde **está** tu hermano? – **Está** en el baño.
2. ¡Qué día tan bonito! Hoy **es** miércoles, 15 de enero.
3. Mañana **habrá** una fiesta en el jardín del señor Núñez.

| Persona | hablar | comer | vivir |
|:--|:-:|:-:|:-:|
| yo | hablé | comí | viví |
| tú | hablaste | comiste | viviste |
| él/ella/usted | habló | comió | vivió |

La cigüeña y el pingüino son animales; el español tiene la letra **ñ**.`,
  latein8_laengen: `**Übersetzung und Formen**

*Mārcus in forō amīcōs exspectat, sed nēmō venit.*
→ Marcus wartet auf dem Forum auf seine Freunde, aber niemand kommt.

| Kasus | Singular | Plural |
|---|---|---|
| Nom. | dominus | dominī |
| Gen. | dominī | dominōrum |
| Dat. | dominō | dominīs |
| Akk. | dominum | dominōs |
| Abl. | dominō | dominīs |

- **amāre**, amō, amāvī, amātum – lieben
- **vidēre**, videō, vīdī, vīsum – sehen
- AcI: *Cicerō dīcit* [*Catilīnam hostem esse*]. → Cicero sagt, **dass** Catilina ein Feind sei.
- Hexameter: – ᴗ ᴗ | – ᴗ ᴗ | – – | – – | – ᴗ ᴗ | – x`,
  geschichte10_zeitstrahl: `### 🕰️ Zeitstrahl: Weimarer Republik

* **9. Nov. 1918** – Ausrufung der Republik (Ph. Scheidemann)
* **28.06.1919** – Versailler Vertrag (Art. 231: Kriegsschuld)
* **1923** – Hyperinflation: 1 US-$ = 4,2 Billionen Mark
* **24.10.1929** – „Schwarzer Donnerstag“
* **30.01.1933** – Hitler wird Reichskanzler

**Ca. 500 v. Chr. → 476 n. Chr. → 1492 → 1789**

Arbeitslose: 1928: 1,4 Mio. | 1930: 3,1 Mio. | 1932: 5,6 Mio. (≈ 30 %)

**Quelle (Z. 12–15):** „Wir wollen […] keine Revanche“, so der Redner am 7./8. Mai.`,
  erdkunde8_klima: String.raw`**Klimadiagramm auswerten: Manaus (3° 6′ S, 60° 1′ W; 72 m ü. NN)**

- Jahresmitteltemperatur: 26,7 °C
- Jahresniederschlag: 2 300 mm (≙ 2300 l/m²)
- humid: N > 2T, arid: N < 2T

**Maßstab 1 : 25 000:** $4\,\text{cm} \mathrel{\widehat{=}} 4 \cdot 25\,000\,\text{cm} = 100\,000\,\text{cm} = 1\,\text{km}$

| Monat | J | F | M | A | M | J | J | A | S | O | N | D |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| T in °C | 26 | 26 | 26 | 26 | 26 | 26 | 27 | 28 | 28 | 28 | 27 | 27 |
| N in mm | 264 | 262 | 298 | 283 | 204 | 103 | 67 | 46 | 63 | 111 | 161 | 220 |

Bevölkerungsdichte: $\frac{83\,200\,000\ \text{Einwohner}}{357\,592\ \text{km}^2} \approx 233\ \frac{\text{Ew.}}{\text{km}^2}$`,
  informatik11_sql_java: `**a) SQL**

${F}sql
SELECT s.name, AVG(n.note) AS schnitt
FROM schueler s JOIN noten n ON s.id = n.schueler_id
WHERE n.fach = 'Mathe' AND n.note <= 4
GROUP BY s.name;
${F}

**b) Java**

${F}java
public int summe(int[] zahlen) {
    int s = 0;
    for (int i = 0; i < zahlen.length; i++) {
        s += zahlen[i];
    }
    return s;
}
${F}

Die Laufzeit ist **O(n)**. Die Variable \`i\` zählt von \`0\` bis \`zahlen.length - 1\`.`,
  informatik9_binaer: String.raw`**Umrechnung:** $1011_2 = 1 \cdot 2^3 + 0 \cdot 2^2 + 1 \cdot 2^1 + 1 \cdot 2^0 = 11_{10}$

$(2F)_{16} = 2 \cdot 16 + 15 = 47$

| A | B | A ∧ B | A ∨ B | ¬A |
|:-:|:-:|:-:|:-:|:-:|
| 0 | 0 | 0 | 0 | 1 |
| 0 | 1 | 0 | 1 | 1 |
| 1 | 0 | 0 | 1 | 0 |
| 1 | 1 | 1 | 1 | 0 |

$\overline{A \land B} = \overline{A} \lor \overline{B}$ (De Morgan)

Speicher: $1\,\text{KiB} = 2^{10}\,\text{Byte} = 1024\,\text{Byte}$; RGB(255, 128, 0) = #FF8000`,
  musik8_tonleiter: `**1. G-Dur-Tonleiter (1 ♯):** g – a – h – c – d – e – fis – g

**2. F-Dur (1 ♭):** f – g – a – b – c – d – e – f

**3. Intervalle:** kleine Terz (3 Halbtöne), reine Quinte (7 Halbtöne)

**4. Kadenz:** I – IV – V⁷ – I → C – F – G⁷ – C

**5. Takt:** Im 3/4-Takt passen 3 ♩ oder 6 ♪ in einen Takt; im 6/8-Takt 6 ♪.

| Begriff | Bedeutung |
|---|---|
| *piano (p)* | leise |
| *forte (f)* | laut |
| *crescendo (<)* | lauter werden |
| *Allegro* (♩ = 120–168) | schnell |`,
  wirtschaft10_zinsen: String.raw`**Zinseszins**

$$K_n = K_0 \cdot \left(1 + \frac{p}{100}\right)^n$$

$$K_5 = 2.500\,€ \cdot \left(1 + \frac{3}{100}\right)^5 = 2.500\,\text{€} \cdot 1{,}03^5 \approx \mathbf{2.898{,}19\,€}$$

$$p\,\% = \frac{W}{G} \cdot 100\,\% = \frac{45\,€}{180\,€} \cdot 100\,\% = 25\,\%$$

Rabatt: $\$80 - 20\,\% = \$64$`,
};
