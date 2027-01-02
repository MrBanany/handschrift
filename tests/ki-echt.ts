// 25 whole homework answers as ChatGPT, Gemini, Claude and Copilot write them, school year 5 to 13; "vorgabe_…" follow src/prompt.ts.
// Used by antworten-echt.test.ts. The names say subject and year.
export const ECHT: Record<string, string> = {
  mathe5_schriftlich: String.raw`Klar, ich helfe dir! 😊 Hier sind die Lösungen zu deinen Aufgaben:

---

### 📝 **Aufgabe 1: Schriftlich addieren**

a) 4.578 + 2.396 = **6.974**
b) 10.000 − 3.478 = **6.522**

### ✖️ Aufgabe 2: Multiplizieren

a) 24 * 15 = 24 * 10 + 24 * 5 = 240 + 120 = **360**
b) 125 x 8 = **1.000**

### ➗ Aufgabe 3: Dividieren mit Rest

a) 47 : 5 = 9 Rest 2 (denn 9 · 5 = 45 und 45 + 2 = 47)
b) 100 ÷ 7 = 14 R 2

### Aufgabe 4: Größen umwandeln

* 3 km 250 m = **3.250 m**
* 2 h 15 min = **135 min**
* 4,5 kg = **4.500 g**
* 7 m² = **700 dm²**

> 💡 **Tipp:** Mache immer die Probe mit der Umkehraufgabe!

---

Möchtest du noch mehr Übungsaufgaben? 🚀`,

  mathe6_brueche: String.raw`**Aufgabe 1**

a) $\frac{2}{3} + \frac{1}{4} = \frac{8}{12} + \frac{3}{12} = \frac{11}{12}$

b) $2\frac{1}{2} - 1\frac{3}{4} = \frac{5}{2} - \frac{7}{4} = \frac{10}{4} - \frac{7}{4} = \frac{3}{4}$

c) $\frac{\cancel{3}^{1}}{4} \cdot \frac{8}{\cancel{9}_{3}} = \frac{2}{3}$

d) $\frac{3}{5} : \frac{9}{10} = \frac{3}{5} \cdot \frac{10}{9} = \frac{30}{45} = \frac{2}{3}$

**Aufgabe 2: Dezimalzahlen**

1/4 = 0,25 und 3/8 = 0,375, also 1/4 < 3/8.

$\frac{1}{3} = 0,\overline{3}$ und $\frac{5}{6} = 0{,}8\overline{3}$

**Aufgabe 3: Textaufgabe**

Anna isst $\frac{1}{4}$ der Pizza, Ben isst $\frac{3}{8}$. Wie viel bleibt übrig?

$$
1 - \left(\frac{1}{4} + \frac{3}{8}\right) = 1 - \frac{5}{8} = \frac{3}{8}
$$

**Antwort:** Es bleiben $\frac{3}{8}$ der Pizza übrig. ✅`,

  mathe7_terme: String.raw`Gerne! Ich löse die Aufgaben Schritt für Schritt:

## 1. Terme vereinfachen

**a)** \(3x + 5y - 2x + 4y = x + 9y\)

**b)** \(4(2a - 3b) - 2(a + b) = 8a - 12b - 2a - 2b = 6a - 14b\)

## 2. Gleichungen lösen

**a)**

\[
\begin{aligned}
5x - 7 &= 2x + 8 &&\mid -2x \\
3x - 7 &= 8 &&\mid +7 \\
3x &= 15 &&\mid :3 \\
x &= 5
\end{aligned}
\]

**Probe:** \(5 \cdot 5 - 7 = 18\) und \(2 \cdot 5 + 8 = 18\) ✔️

Lösungsmenge: \(\mathbb{L} = \{5\}\)

**b)**

\[
\begin{align*}
\frac{x}{4} + 3 &= 5 \quad | -3 \\[4pt]
\frac{x}{4} &= 2 \quad | \cdot 4 \\[4pt]
x &= 8
\end{align*}
\]

## 3. Prozentrechnung

Ein Pullover kostet 60 €. Er wird um 15 % reduziert.

\[
W = \frac{G \cdot p}{100} = \frac{60\,\text{€} \cdot 15}{100} = 9\,\text{€}
\]

Neuer Preis: \(60\,\text{€} - 9\,\text{€} = \boxed{51\,\text{€}}\)

Wenn du möchtest, kann ich dir auch zeigen, wie man den Grundwert berechnet.`,

  mathe8_funktionen: String.raw`Um die Aufgabe zu lösen, gehen wir wie folgt vor:

### Schritt 1: Steigung berechnen

Gegeben sind die Punkte $P(1 \mid 3)$ und $Q(4 \mid 9)$.

$$m = \frac{y_2 - y_1}{x_2 - x_1} = \frac{9 - 3}{4 - 1} = \frac{6}{3} = 2$$

### Schritt 2: $y$-Achsenabschnitt berechnen

Setze $P$ in $y = mx + b$ ein:

$$3 = 2 \cdot 1 + b \quad \Rightarrow \quad b = 1$$

### Schritt 3: Funktionsgleichung aufstellen

$$\mathbf{y = 2x + 1}$$

### Schritt 4: Nullstelle

$$0 = 2x + 1 \iff x = -\frac{1}{2} = -0{,}5$$

Somit liegt die Nullstelle bei $N\left(-\frac{1}{2}\,\middle|\,0\right)$.

### Wertetabelle

| $x$ | $-2$ | $-1$ | $0$ | $1$ | $2$ |
|:---:|:---:|:---:|:---:|:---:|:---:|
| $f(x)$ | $-3$ | $-1$ | $1$ | $3$ | $5$ |

**Zusammenfassung:** Die Gerade hat die Gleichung $y = 2x + 1$, die Steigung $m = 2$ und schneidet die $y$-Achse bei $1$.`,

  mathe9_pythagoras: String.raw`**Gegeben:** rechtwinkliges Dreieck mit $a = 6\text{ cm}$, $b = 8\text{ cm}$, $\gamma = 90^{\circ}$

**Gesucht:** $c$, $\alpha$, $\beta$, $A$

**Lösung:**

1. **Hypotenuse $c$** (Satz des Pythagoras):
   $$c^2 = a^2 + b^2$$
   $$c = \sqrt{a^2 + b^2} = \sqrt{(6\text{ cm})^2 + (8\text{ cm})^2} = \sqrt{100\text{ cm}^2} = 10\text{ cm}$$

2. **Winkel $\alpha$:**
   $$\sin(\alpha) = \frac{\text{Gegenkathete}}{\text{Hypotenuse}} = \frac{a}{c} = \frac{6}{10} = 0{,}6$$
   $$\alpha = \sin^{-1}(0{,}6) \approx 36{,}87^\circ$$

3. **Winkel $\beta$:**
   $$\beta = 180^\circ - 90^\circ - 36{,}87^\circ = 53{,}13^\circ$$

4. **Flächeninhalt:**
   $$A = \frac{1}{2} \cdot a \cdot b = \frac{1}{2} \cdot 6\text{ cm} \cdot 8\text{ cm} = 24\text{ cm}^2$$

**Ergebnis:**
- $c = 10\text{ cm}$
- $\alpha \approx 36{,}9^\circ$, $\beta \approx 53{,}1^\circ$
- $A = 24\text{ cm}^2$`,

  mathe9_quadratisch_claude: String.raw`# Quadratische Gleichungen

## Aufgabe 1

**a) x² + 6x + 5 = 0**

Mit der pq-Formel (p = 6, q = 5):

$$x_{1/2} = -\frac{p}{2} \pm \sqrt{\left(\frac{p}{2}\right)^2 - q}$$

$$x_{1/2} = -3 \pm \sqrt{9 - 5} = -3 \pm 2$$

$$x_1 = -1 \qquad x_2 = -5$$

**b) 2x² − 8 = 0**

2x² = 8 | : 2
x² = 4 | √
x₁ = 2, x₂ = −2

**c) Scheitelpunktform von f(x) = x² − 4x + 1**

f(x) = x² − 4x + 2² − 2² + 1
f(x) = (x − 2)² − 3

→ Scheitelpunkt S(2 | −3)

## Aufgabe 2 (Satz von Vieta)

$x_1 + x_2 = -p$ und $x_1 \cdot x_2 = q$

Probe für a): (−1) + (−5) = −6 ✓ und (−1) · (−5) = 5 ✓`,

  mathe10_exponential: String.raw`### Aufgabe: Bakterienwachstum

Eine Kultur hat anfangs $500$ Bakterien und verdoppelt sich alle $3$ Stunden.

**a) Funktionsgleichung**

$$N(t) = N_0 \cdot a^t = 500 \cdot 2^{\frac{t}{3}}$$

Alternativ: $N(t) = 500 \cdot (\sqrt[3]{2})^t \approx 500 \cdot 1{,}26^t$

**b) Bestand nach 10 Stunden**

$$N(10) = 500 \cdot 2^{10/3} \approx 500 \cdot 10{,}08 = 5.040$$

**c) Wann sind es 20 000 Bakterien?**

$$\begin{aligned} 20\,000 &= 500 \cdot 2^{\frac{t}{3}} && | :500 \\ 40 &= 2^{\frac{t}{3}} && | \log_2 \\ \log_2(40) &= \frac{t}{3} && | \cdot 3 \\ t &= 3 \cdot \frac{\lg 40}{\lg 2} \approx 15{,}97 \end{aligned}$$

Nach ca. $16\,\text{h}$ sind es $20\,000$ Bakterien.

**d) Halbwertszeit von Jod-131 ($\lambda = 0{,}0866\,\frac{1}{\text{d}}$)**

$$T_{1/2} = \frac{\ln(2)}{\lambda} = \frac{0{,}693}{0{,}0866\,\text{d}^{-1}} \approx 8\,\text{d}$$`,

  mathe11_kurve: String.raw`Natürlich! Hier ist die vollständige Kurvendiskussion für **f(x) = x³ − 3x²**:

## 1️⃣ Definitionsbereich & Symmetrie
- $D_f = \mathbb{R}$
- $f(-x) = -x^3 - 3x^2 \neq f(x) \neq -f(x)$ ⟹ keine Symmetrie

## 2️⃣ Verhalten im Unendlichen
$$\lim_{x \to +\infty} f(x) = +\infty \qquad \lim_{x \to -\infty} f(x) = -\infty$$

## 3️⃣ Nullstellen
$$f(x) = 0 \Leftrightarrow x^2(x-3) = 0$$
$$\Rightarrow x_{1,2} = 0 \text{ (doppelt)}, \quad x_3 = 3$$

## 4️⃣ Extrempunkte
$f'(x) = 3x^2 - 6x$, $f''(x) = 6x - 6$, $f'''(x) = 6$

**Notwendige Bedingung:** $f'(x_E) = 0$
$$3x(x - 2) = 0 \Rightarrow x_{E_1} = 0,\ x_{E_2} = 2$$

**Hinreichende Bedingung:** $f'(x_E) = 0 \wedge f''(x_E) \neq 0$
- $f''(0) = -6 < 0$ → **Hochpunkt** $HP(0|0)$
- $f''(2) = 6 > 0$ → **Tiefpunkt** $TP(2|-4)$

## 5️⃣ Wendepunkt
$$f''(x_W) = 0 \Rightarrow x_W = 1, \quad f'''(1) = 6 \neq 0 \Rightarrow WP(1|-2)$$

Wendetangente: $t(x) = f'(1)(x-1) + f(1) = -3(x-1) - 2 = -3x + 1$

---
📌 **Merke:** Bei $f''(x_E) < 0$ liegt ein Hochpunkt vor!

Soll ich dir den Graphen auch noch zeichnen? 📈`,

  mathe12_integral: String.raw`**Aufgabe 3a)**

Schnittstellen von \(f(x)=x^2\) und \(g(x)=x+2\):

\[x^2 = x + 2 \;\Longleftrightarrow\; x^2 - x - 2 = 0 \;\Longleftrightarrow\; (x-2)(x+1)=0\]

Also \(x_1=-1\) und \(x_2=2\).

**Aufgabe 3b)**

\[
A=\int_{-1}^{2}\bigl(g(x)-f(x)\bigr)\,\mathrm{d}x
=\int_{-1}^{2}\left(x+2-x^2\right)\,\mathrm{d}x
\]

\[
=\left[\frac{1}{2}x^2+2x-\frac{1}{3}x^3\right]_{-1}^{2}
=\left(2+4-\frac{8}{3}\right)-\left(\frac12-2+\frac13\right)
=\frac{10}{3}+\frac{7}{6}=\frac{27}{6}=4{,}5
\]

\[
\boxed{A=4{,}5\ \text{FE}}
\]

**Aufgabe 4: partielle Integration**

\[
\int x\,e^{2x}\,dx = \underbrace{x}_{u}\cdot\underbrace{\tfrac12 e^{2x}}_{v} - \int 1\cdot\tfrac12 e^{2x}\,dx = \tfrac12 x e^{2x}-\tfrac14 e^{2x}+C
\]

**Aufgabe 5: Rotationsvolumen**

\[
V=\pi\int_0^4\left(\sqrt{x}\right)^2dx=\pi\left[\frac{x^2}{2}\right]_0^4=8\pi\approx25{,}13\ \text{VE}
\]`,

  mathe12_vektor_gemini: String.raw`Hier ist der Lösungsweg für die Aufgabe zur Lagebeziehung:

**1. Geraden aufstellen**

$$g: \vec{x} = \begin{pmatrix} 1 \\ 0 \\ 2 \end{pmatrix} + r \cdot \begin{pmatrix} 2 \\ 1 \\ -1 \end{pmatrix}, \quad h: \vec{x} = \begin{pmatrix} 3 \\ 4 \\ -2 \end{pmatrix} + s \cdot \begin{pmatrix} 0 \\ -3 \\ 3 \end{pmatrix}$$

**2. Parallelität prüfen**

Die Richtungsvektoren sind keine Vielfachen voneinander: $\begin{pmatrix} 2 \\ 1 \\ -1 \end{pmatrix} \neq k \cdot \begin{pmatrix} 0 \\ -3 \\ 3 \end{pmatrix}$. Also **nicht parallel**.

**3. Gleichsetzen**

$$\begin{vmatrix} 1 + 2r = 3 \\ r = 4 - 3s \\ 2 - r = -2 + 3s \end{vmatrix}$$

* **(I)** $1 + 2r = 3 \implies r = 1$
* **(II)** $1 = 4 - 3s \implies s = 1$
* **(III)** $2 - 1 = -2 + 3 \cdot 1 \implies 1 = 1$ (wahre Aussage)

**4. Schnittpunkt**

$$\vec{OS} = \begin{pmatrix} 1 \\ 0 \\ 2 \end{pmatrix} + 1 \cdot \begin{pmatrix} 2 \\ 1 \\ -1 \end{pmatrix} = \begin{pmatrix} 3 \\ 1 \\ 1 \end{pmatrix} \implies S(3|1|1)$$

**5. Abstand zur Ebene** $E: 2x_1 - x_2 + 2x_3 = 9$

$$d(S;E) = \frac{|2 \cdot 3 - 1 \cdot 1 + 2 \cdot 1 - 9|}{\sqrt{2^2 + (-1)^2 + 2^2}} = \frac{|-2|}{\sqrt{9}} = \frac{2}{3}\text{ LE}$$`,

  mathe13_stochastik: String.raw`## Lösung: Hypothesentest (rechtsseitig)

**Geg.:** $n = 100$, $p_0 = 0{,}4$, $\alpha = 5\,\%$

$H_0: p \leq 0{,}4$ gegen $H_1: p > 0{,}4$

**X:** Anzahl der Treffer, $X \sim B(100;\,0{,}4)$

$$\mu = n \cdot p = 40, \qquad \sigma = \sqrt{n \cdot p \cdot (1-p)} = \sqrt{24} \approx 4{,}90$$

Gesucht ist das kleinste $k$ mit

$$P(X \geq k) = 1 - P(X \leq k-1) \leq 0{,}05$$

$$P(X = k) = \binom{100}{k} \cdot 0{,}4^k \cdot 0{,}6^{100-k}$$

| $k$ | $P(X \le k-1)$ | $P(X \ge k)$ |
|---|---|---|
| 48 | 0,9362 | 0,0638 |
| **49** | **0,9577** | **0,0423** |

$\Rightarrow$ Ablehnungsbereich $\overline{A} = \{49; 50; \dots; 100\}$

**Entscheidungsregel:** Bei mindestens 49 Treffern wird $H_0$ verworfen.

**Bedingte Wahrscheinlichkeit** (Satz von Bayes):

$$P_B(A) = \frac{P(A \cap B)}{P(B)} = \frac{P(A) \cdot P_A(B)}{P(A) \cdot P_A(B) + P(\overline{A}) \cdot P_{\overline{A}}(B)}$$

$$P_{+}(K) = \frac{0{,}01 \cdot 0{,}95}{0{,}01 \cdot 0{,}95 + 0{,}99 \cdot 0{,}02} \approx 32{,}4\,\%$$`,

  mathe_gleichungssystem_text: String.raw`Lösung (Additionsverfahren)

I:  2x + 3y = 12
II: 4x - 3y = 6

Schritt 1: I + II
6x = 18   | :6
x = 3

Schritt 2: x in I einsetzen
2*3 + 3y = 12
6 + 3y = 12   | -6
3y = 6   | :3
y = 2

Ergebnis: L = {(3|2)}

Probe in II: 4*3 - 3*2 = 12 - 6 = 6 (stimmt)

Potenzen: 2^3 * 2^4 = 2^(3+4) = 2^7 = 128
Wurzeln: sqrt(50) = sqrt(25*2) = 5*sqrt(2) ≈ 7,07
Ungleichung: -2x <= 6 => x >= -3
Betrag: |x - 2| = 5 => x1 = 7, x2 = -3`,

  vorgabe_mathe10: String.raw`1a)
$2x^2 - 12x + 10 = 0 \quad | :2$
$x^2 - 6x + 5 = 0$
$x_{1,2} = 3 \pm \sqrt{3^2 - 5}$
$x_{1,2} = 3 \pm 2$
$\underline{\underline{x_1 = 5}}$, $\underline{\underline{x_2 = 1}}$

1b)
$\frac{3}{x - 1} = \frac{2}{x + 1} \quad | \cdot (x - 1)(x + 1)$
$3(x + 1) = 2(x - 1)$
$3x + 3 = 2x - 2 \quad | -2x - 3$
$\underline{\underline{x = -5}}$

2)
Volumen Kegel:
$V = \frac{1}{3} \pi r^2 h$
$V = \frac{1}{3} \pi \cdot (4\,\text{cm})^2 \cdot 9\,\text{cm}$
$\underline{\underline{V \approx 150,8\,\text{cm}^3}}$

Mantelfläche:
$s = \sqrt{h^2 + r^2} = \sqrt{81\,\text{cm}^2 + 16\,\text{cm}^2} \approx 9,85\,\text{cm}$
$M = \pi \cdot r \cdot s$
$\underline{\underline{M \approx 123,8\,\text{cm}^2}}$

3)
$\log_2(8) + \log_2(4) = \log_2(32) = 5$
$\left(\frac{2}{3}\right)^{-2} = \left(\frac{3}{2}\right)^2 = \frac{9}{4}$
$\frac{a^5 \cdot a^{-2}}{a^{n+1}} = a^{2-n}$`,

  vorgabe_physik: String.raw`1)
$F_H = m \cdot g \cdot \sin(\alpha)$
$F_H = 50\,\text{kg} \cdot 9,81\,\frac{\text{m}}{\text{s}^2} \cdot \sin(30^\circ)$
$\underline{\underline{F_H \approx 245\,\text{N}}}$

2)
Energieerhaltung:
$E_{\text{pot}} = E_{\text{kin}}$
$m g h = \frac{1}{2} m v^2 \quad | :m \quad | \cdot 2$
$v^2 = 2 g h$
$v = \sqrt{2 \cdot 9,81\,\frac{\text{m}}{\text{s}^2} \cdot 5\,\text{m}}$
$\underline{\underline{v \approx 9,9\,\text{m/s}}}$
Der Ball trifft mit etwa 9,9 m/s auf.

3)
$\frac{1}{R_{\text{ges}}} = \frac{1}{R_1} + \frac{1}{R_2} = \frac{1}{100\,\Omega} + \frac{1}{200\,\Omega} = \frac{3}{200\,\Omega}$
$\underline{\underline{R_{\text{ges}} \approx 66,7\,\Omega}}$

[[schaltplan: Batterie 9V, Schalter, parallel(R1=100Ω, R2=200Ω)]]`,

  physik11_gpt: String.raw`### **Gegeben**

* \(Q = 2{,}0 \times 10^{-6}\,\mathrm{C}\)
* \(d = 5\,\mathrm{mm} = 5 \cdot 10^{-3}\,\mathrm{m}\)
* \(\varepsilon_0 = 8{,}854 \cdot 10^{-12}\,\frac{\mathrm{As}}{\mathrm{Vm}}\)
* \(A = 0{,}04\,\mathrm{m^2}\)

### **Lösung**

**1. Kapazität**

\[
C = \varepsilon_0 \varepsilon_r \frac{A}{d} = 8{,}854\cdot10^{-12}\,\frac{\mathrm{As}}{\mathrm{Vm}} \cdot \frac{0{,}04\,\mathrm{m^2}}{5\cdot10^{-3}\,\mathrm{m}} \approx 7{,}1\cdot10^{-11}\,\mathrm{F} = 71\,\mathrm{pF}
\]

**2. Spannung**

\[
U = \frac{Q}{C} = \frac{2{,}0\cdot10^{-6}\,\mathrm{C}}{7{,}1\cdot10^{-11}\,\mathrm{F}} \approx 2{,}8\cdot10^{4}\,\mathrm{V} = 28\,\mathrm{kV}
\]

**3. Wellenlänge (de Broglie)**

\[
\lambda = \frac{h}{p} = \frac{h}{\sqrt{2 m_e e U}}, \qquad \Delta E = h \cdot f = \hbar\omega
\]

**4. Induktion**

\[
U_\text{ind} = -N \cdot \frac{\mathrm{d}\Phi}{\mathrm{d}t}, \quad \vec{F}_L = q \cdot (\vec{v} \times \vec{B})
\]

✅ **Endergebnis:** Die Spannung beträgt rund **28 kV**.`,

  physik8_copilot: String.raw`**Aufgabe: Durchschnittsgeschwindigkeit**

Ein Auto fährt in 1,5 h eine Strecke von 120 km.

- **Formel:** v = s/t
- **Einsetzen:** v = 120 km / 1,5 h
- **Ergebnis:** v = **80 km/h** ≈ 22,2 m/s

**Umrechnung:** 1 m/s = 3,6 km/h → 80 km/h : 3,6 ≈ 22,2 m/s

**Dichte von Eisen:** ρ = m/V = 78,6 g / 10 cm^3 = 7,86 g/cm^3

**Druck:** p = F/A = 600 N / 0,02 m² = 30.000 Pa = 300 hPa = 0,3 bar

**Hebelgesetz:** F1 · a1 = F2 · a2 ⇒ F2 = (F1 · a1)/a2 = (20 N · 30 cm)/10 cm = 60 N

[1](https://www.leifiphysik.de/mechanik) [2](https://de.wikipedia.org/wiki/Hebelgesetz)`,

  chemie9_redox: String.raw`## Redoxreaktion: Eisenoxid und Aluminium (Thermit) 🔥

**Reaktionsgleichung:**

$$\text{Fe}_2\text{O}_3 + 2\,\text{Al} \longrightarrow 2\,\text{Fe} + \text{Al}_2\text{O}_3$$

**Oxidation:** $\text{Al} \rightarrow \text{Al}^{3+} + 3\,e^-$
**Reduktion:** $\text{Fe}^{3+} + 3e^- \rightarrow \text{Fe}$

**Stoffmenge und Masse:**

$$n(\text{Fe}_2\text{O}_3) = \frac{m}{M} = \frac{16\,\text{g}}{159{,}7\,\frac{\text{g}}{\text{mol}}} \approx 0{,}1\,\text{mol}$$

$$m(\text{Fe}) = n \cdot M = 0{,}2\,\text{mol} \cdot 55{,}85\,\tfrac{\text{g}}{\text{mol}} = 11{,}2\,\text{g}$$

**Nachweise:**

| Ion | Reagenz | Beobachtung |
|---|---|---|
| Cl⁻ | AgNO₃ | weißer Niederschlag |
| SO₄²⁻ | BaCl₂ | weißer Niederschlag |
| CO₃²⁻ | HCl | Gasentwicklung (CO₂↑) |
| NH₄⁺ | NaOH | stechender Geruch |

pH-Wert: pH = −log c(H₃O⁺) = −log(10⁻³) = 3`,

  vorgabe_chemie: String.raw`1)
$\ce{CaCO3 + 2HCl -> CaCl2 + H2O + CO2 ^}$
- Gas steigt auf -> CO2
- Kalkwasser wird trüb -> **Nachweis**

2)
$\ce{Zn + Cu^2+ -> Zn^2+ + Cu}$
Oxidation: $\ce{Zn -> Zn^2+ + 2e-}$
Reduktion: $\ce{Cu^2+ + 2e- -> Cu}$

3)
$c = \frac{n}{V}$
$c = \frac{0,5\,\text{mol}}{2\,\text{L}}$
$\underline{\underline{c = 0,25\,\text{mol/L}}}$

4)
$K_c = \frac{c^2(\ce{NH3})}{c(\ce{N2}) \cdot c^3(\ce{H2})}$
$\ce{CH3COOH + H2O <=> CH3COO- + H3O+}$
Druck hoch -> Gleichgewicht nach rechts (weniger Gasteilchen)`,

  bio_gemini: String.raw`Hier ist eine übersichtliche Antwort auf deine Frage zur Enzymatik:

### 1. Schlüssel-Schloss-Prinzip
Enzyme sind **Biokatalysatoren**. Sie setzen die **Aktivierungsenergie** ($E_A$) herab und werden dabei nicht verbraucht.

* **Substratspezifität:** Nur ein passendes Substrat bindet am aktiven Zentrum.
* **Wirkungsspezifität:** Ein Enzym katalysiert nur *eine* Reaktion.
    * Beispiel: *Urease* spaltet Harnstoff.
    * $E + S \rightleftharpoons ES \rightarrow E + P$

### 2. Einflussfaktoren

| Faktor | Wirkung | Grund |
| :--- | :--- | :--- |
| **Temperatur** | RGT-Regel: +10 °C → 2- bis 3-fach schneller | mehr Teilchenstöße |
| **pH-Wert** | Optimum, z. B. Pepsin bei pH 2 | Ladungen der Aminosäurereste ändern sich |
| **Hemmstoffe** | kompetitiv oder allosterisch | Zentrum blockiert bzw. verformt |

### 3. Kreuzungsschema (Aa × Aa)

| | A | a |
|---|---|---|
| **A** | AA | Aa |
| **a** | Aa | aa |

Verhältnis der Phänotypen: **3:1**

Hast du noch weitere Fragen zu den Enzymen oder soll ich dir ein paar Übungsaufgaben erstellen?`,

  deutsch_gedicht: String.raw`# Gedichtanalyse: „Der Panther" (Rainer Maria Rilke, 1902)

**Einleitung**

Das Gedicht „Der Panther" von Rainer Maria Rilke aus dem Jahr 1902 handelt von einem gefangenen Panther im Jardin des Plantes in Paris. Es thematisiert den Verlust von Freiheit und Lebenswillen.

**Hauptteil**

Das Gedicht besteht aus drei Strophen mit je vier Versen. Es liegt durchgehend ein **Kreuzreim** (abab) vor, und das Metrum ist ein **fünfhebiger Jambus**. Die Kadenzen wechseln sich ab, was die eintönige Bewegung des Tieres unterstreicht.

In der ersten Strophe wird der *müde Blick* des Panthers beschrieben (vgl. V. 1 f.). Die **Personifikation** der Stäbe zeigt, dass für ihn nur noch das Gitter existiert. Die Zahl „tausend" (V. 3) ist eine **Hyperbel** und macht die Ausweglosigkeit deutlich.

**Schluss**

Insgesamt zeigt Rilke – typisch für das *Dinggedicht* –, wie Gefangenschaft ein Lebewesen innerlich zerstört. Auch heute lässt sich das auf Menschen übertragen, die keinen Ausweg mehr sehen…

---

**Hinweis:** Achte darauf, deine eigene Meinung im Schlussteil zu ergänzen.

Ich hoffe, das hilft dir weiter! Wenn du magst, kann ich den Text auch kürzer formulieren.`,

  englisch_comment: String.raw`Certainly! Here's a comment on the topic "Should school uniforms be compulsory?":

---

**Should School Uniforms Be Compulsory?**

It's a well-known fact that many British schools require uniforms. But should they be compulsory in Germany, too? In my opinion, they shouldn't.

On the one hand, uniforms may reduce bullying, since pupils can't judge each other by expensive brands. *"Uniforms create a sense of belonging,"* supporters often say. Moreover, getting dressed takes less time in the morning.

On the other hand, clothes are a form of self-expression — and young people need that. What's more, a full set can cost £100–£150, which isn't exactly cheap.

All in all, I'm convinced that schools shouldn't force students to wear uniforms.

*(Word count: 112)*

---

**Useful phrases:**
- *in my opinion* – meiner Meinung nach
- *on the one hand … on the other hand* – einerseits … andererseits
- *moreover / what's more* – außerdem

Let me know if you'd like me to adjust the tone or length!`,

  franzoesisch: String.raw`Bien sûr ! Voici la solution :

**Exercice 1 – Le passé composé**

1. Hier, j'**ai mangé** une crêpe à Besançon.
2. Nous **sommes allés** au cinéma.
3. Elle **s'est levée** à 7 h 30.
4. Ils **n'ont pas fini** leurs devoirs.

**Exercice 2 – Les pronoms**

- « Tu vois Léa ? » – « Oui, je **la** vois. »
- « Vous allez à l'école ? » – « Non, nous n'**y** allons pas. »

**Exercice 3 – Mon week-end**

Ce week-end, j'ai rendu visite à ma grand-mère à Nîmes. Nous avons fait un gâteau au chocolat et, l'après-midi, nous nous sommes promenés près de la forêt. C'était génial ! Où est-ce que tu es allé, toi ?

N'hésite pas si tu as d'autres questions !`,

  geschichte_gpt: String.raw`## Ursachen der Industrialisierung in England (ca. 1760–1850)

**Kurzantwort:** England hatte *Rohstoffe, Kapital und Arbeitskräfte* – und politische Stabilität seit der **Glorious Revolution** (1688/89).

1. **Landwirtschaftliche Revolution**
   – höhere Erträge durch Fruchtwechselwirtschaft
   – *Enclosures* → Kleinbauern verlieren ihr Land → ziehen in die Städte
2. **Bevölkerungswachstum**
   – von ca. 6 Mio. (1750) auf ca. 21 Mio. (1851)
3. **Technische Erfindungen**
   – Spinning Jenny (1764), Dampfmaschine von James Watt (1769)
4. **Kolonien & Handel**
   – billige Baumwolle, neue Absatzmärkte

### Folgen

| Positiv ✅ | Negativ ❌ |
|---|---|
| mehr Waren, sinkende Preise | 14–16 h Arbeit pro Tag |
| neue Berufe | Kinderarbeit |
| Eisenbahn (ab 1825) | Wohnungsnot, Seuchen |

**Zeitstrahl:** 1764 ➡️ 1769 ➡️ 1825 ➡️ 1835 (erste dt. Eisenbahn Nürnberg–Fürth)

Quellen: [bpb.de](https://www.bpb.de), [Planet Wissen](https://www.planet-wissen.de) 【3†source】

👉 **Fazit in einem Satz:** Die Industrialisierung begann in England, weil dort mehrere günstige Bedingungen gleichzeitig zusammenkamen.`,

  informatik_claude: String.raw`Hier ist die Lösung zu Aufgabe 2:

## a) Binärzahlen

1. 13₁₀ = 1101₂, denn 8 + 4 + 0 + 1 = 13
2. 1010 1111₂ = 175₁₀ = AF₁₆
3. $2^8 - 1 = 255$

## b) Bubblesort in Java

` + '```java' + String.raw`
public static void sort(int[] a) {
    for (int i = 0; i < a.length - 1; i++) {
        for (int j = 0; j < a.length - 1 - i; j++) {
            if (a[j] > a[j + 1]) {
                int tmp = a[j];
                a[j] = a[j + 1];
                a[j + 1] = tmp;
            }
        }
    }
}
` + '```' + String.raw`

**Laufzeit:** $\mathcal{O}(n^2)$ im Worst Case, ` + "`O(n)`" + String.raw` im Best Case (mit Abbruch).

## c) SQL-Abfrage

` + '```sql' + String.raw`
SELECT name, COUNT(*) AS anzahl
FROM schueler
WHERE klasse = '10b' AND note <= 2
GROUP BY name
ORDER BY anzahl DESC;
` + '```' + String.raw`

## d) Wahrheitstabelle für A ∧ ¬B

| A | B | ¬B | A ∧ ¬B |
|:-:|:-:|:-:|:-:|
| 0 | 0 | 1 | 0 |
| 0 | 1 | 0 | 0 |
| 1 | 0 | 1 | 1 |
| 1 | 1 | 0 | 0 |`,

  vorgabe_gemischt: String.raw`1)
a) Die Hauptstadt von Australien ist Canberra.
b) ca. 27 Mio. Einwohner

2)
- Passatwinde -> feuchte Luft steigt am Äquator auf
- Abkühlung -> Wolken -> **Zenitalregen**
- trockene Luft sinkt bei ca. 30° ab -> Wüsten

3)
| Merkmal | Savanne | Regenwald |
|---|---|---|
| Regen | 500-1500 mm | > 2000 mm |
| Bäume | wenige | sehr viele |

4)
Maßstab 1 : 25 000
1 cm -> 25 000 cm = 250 m
4,8 cm -> 4,8 * 250 m = 1200 m = 1,2 km`,
};
