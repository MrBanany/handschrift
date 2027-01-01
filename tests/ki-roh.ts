// Ten raw copies as they arrive on phone, tablet and PC without the app's own prompt: half of them maths.
// Z: the zero-width space KaTeX leaves behind fractions, indices and roots.
const Z = '\u200b';

export const ROH = {
  gpt_markiert: `ChatGPT said:
Klar, hier ist die Lösung:

Wir lösen die Gleichung x2−6x+5=0x^2 - 6x + 5 = 0x2−6x+5=0 mit der pq-Formel.

x1,2=−p2±(p2)2−qx_{1,2} = -\\frac{p}{2} \\pm \\sqrt{\\left(\\frac{p}{2}\\right)^2 - q}x1,2${Z}=−2p${Z}±(2p${Z})2−q${Z}

Dabei ist ppp die Zahl vor xxx und q=5q = 5q=5.

x1,2=3±9−5=3±2x_{1,2} = 3 \\pm \\sqrt{9 - 5} = 3 \\pm 2x1,2${Z}=3±9−5${Z}=3±2

Also x1=5x_1 = 5x1${Z}=5 und x2=1x_2 = 1x2${Z}=1.

Soll ich dir noch zeigen, wie man die Probe macht?`,

  gpt_zeilen: `Gerne!

Der Satz des Pythagoras lautet
a
2
+
b
2
=
c
2
a^2 + b^2 = c^2
a
2
+b
2
=c
2
 und gilt nur im rechtwinkligen Dreieck.

Also:

c
=
25
=
5
c = \\sqrt{25} = 5
c=
25
${Z}
=5

Die Hypotenuse ist 5 cm lang.

Ich hoffe, das hilft dir weiter!`,

  gemini_zeilen: `Gedankengang anzeigen
Zuerst die Ableitung:

f
′
(x)=2x−4

Dann gilt x
2
=9 und damit:

x
1
${Z}
=3

Die Steigung ist
m
=
2
1
${Z}

Fertig gerechnet.`,

  gpt_knopf: String.raw`Natürlich! Wir berechnen das Integral Schritt für Schritt:

\[
\int_0^2 (3x^2 + 1)\, dx
\]

**1. Stammfunktion bilden**

\[
F(x) = x^3 + x
\]

**2. Grenzen einsetzen**

\[
F(2) - F(0) = (8 + 2) - 0 = 10
\]

**Ergebnis:** Der Flächeninhalt beträgt \(10\) Flächeneinheiten.

---

Möchtest du, dass ich dir dazu noch eine Übungsaufgabe gebe?`,

  gpt_tabelle: `Hier ist die Wertetabelle:

x	f(x)
0	11 1
1	2x2=22x^2 = 22x2=2
2	88 8

Der Graph ist eine Parabel.`.replace('11 1', '$1$').replace('88 8', '$8$'),

  gemini_knopf: String.raw`Hier ist die Berechnung der Wahrscheinlichkeit:

### 1. Gegeben
*   Urne mit **3 roten** und **5 blauen** Kugeln
*   Es wird zweimal ohne Zurücklegen gezogen [cite: 1]

### 2. Rechnung
$$P(\text{rot, rot}) = \frac{3}{8} \cdot \frac{2}{7} = \frac{6}{56} \approx 10{,}7\,\%$$

[cite_start]Die Wahrscheinlichkeit liegt bei rund $10{,}7\,\%$. [cite: 2, 3]

Soll ich dir auch das Baumdiagramm dazu zeigen?`,

  copilot_geschichte: `Die Weimarer Republik scheiterte aus mehreren Gründen[^1^]:

1.\tWirtschaftskrise: Ab 1929 waren Millionen Menschen arbeitslos.
2.\tPolitische Instabilität: Die Regierungen wechselten ständig.[1]
3.\tVersailler Vertrag: Viele empfanden ihn als Demütigung.

Zusammen führte das zum Aufstieg der NSDAP【4†source】.

Sag Bescheid, wenn du mehr zu einem Punkt wissen willst.`,

  gpt_quellen: `Die Photosynthese findet in den Chloroplasten statt. \uE200cite\uE202turn0search1\uE201

Wikipedia
+2

Dabei entstehen Glucose und Sauerstoff.:contentReference[oaicite:0]{index=0}

•\tLichtreaktion: in den Thylakoiden
•\tCalvin-Zyklus: im Stroma

Wenn du möchtest, kann ich dir das auch als Zusammenfassung schreiben.`,

  gpt_code: `Klar! Hier ist ein Beispiel:

python
Code kopieren
for i in range(3):
    print(i)

Das Programm gibt die Zahlen 0 bis 2 aus.
ChatGPT kann Fehler machen. Überprüfe wichtige Informationen.`,

  claude_englisch: `Here’s a short summary:

The poem is about a lonely traveller. The author uses many metaphors, for example "the road is a river".

In my opinion the last verse is the most important one, because it shows hope.

Hope this helps! Let me know if you want me to change the tone.`,
};
