# Methods: how plausible is it that this profit is luck?

Page numbers are the paper's printed pages unless marked "pdf p". Every number quoted from a worked example was recomputed; see `worked-examples.json`. "Computed here" marks our own calculations, which come from no paper.

Notation: `SR` is a **per-period** Sharpe ratio (not annualised) unless stated, `T` or `n` the number of returns, `N` the number of versions tried, `Y` years, `Φ`/`φ` the standard normal cdf/density, `γ3` skewness, `γ4` **raw** kurtosis (normal = 3).

## Summary of what to use

| Method | Use it? | Role |
|---|---|---|
| PSR standard error | Yes | Turns returns into the `z` everything else needs |
| MinTRL | Yes | "How much longer a record would you need?" |
| Expected maximum of N trials | Yes | Best single picture of selection luck |
| DSR | Show as a secondary figure | Familiar name; not a probability of luck |
| PBO / CSCV | Only when all variants' return series are uploaded | Tests the selection *process* |
| Reality Check | No, superseded by SPA | |
| SPA (consistent version) | Yes, when all variants are uploaded | Best frequentist p-value; handles correlated variants |
| Haircut Sharpe | Optional: Bonferroni/Šidák only | Easy to explain; the Holm/BHY versions need outside assumptions |
| Stationary bootstrap + corrected block length | Yes | Engine for SPA and for intervals |
| Lo's autocorrelation adjustment / HAC | Yes | Required whenever returns are autocorrelated |
| Mixture-prior posterior (the proposed verdict) | Yes, with the corrections in section 10 | The only one here that outputs P(no edge) |

---

## 1. PSR and minimum track record length

Bailey & López de Prado (2012), "The Sharpe Ratio Efficient Frontier". [Author PDF, July 2012](https://www.davidhbailey.com/dhbpapers/sharpe-frontier.pdf)

**Question.** If the true Sharpe were exactly `SR*`, how often would a sample this long show less than what we observed?

**Inputs.** Returns (for SR, γ3, γ4, n) and a benchmark `SR*`.

**Formulas.**

```
Var(SR)    = [1 + SR²/2 - γ3·SR + (γ4-3)/4·SR²] / n                       eq 8, p8 (n-1 in practice)
PSR(SR*)   = Φ( (SR - SR*)·sqrt(n-1) / sqrt(1 - γ3·SR + (γ4-1)/4·SR²) )   eq 11, p9
MinTRL     = 1 + [1 - γ3·SR + (γ4-1)/4·SR²]·( z_α / (SR - SR*) )²         eq 13, p11 (observations)
```

**When it breaks.**
- Asymptotic: the paper itself asks for more than about 30 observations. Skew and kurtosis estimates are very noisy in small samples.
- It assumes no autocorrelation. Combine it with section 7.
- It knows nothing about how many versions were tried.
- Annualised SR put into the formula gives nonsense. This is the most common implementation bug. So is using excess kurtosis.
- The bracket under the root can become tiny for large positive skew. Guard against values ≤ 0.

**Is the skew adjustment worth it? Yes** (computed here; 60,000 simulated no-edge tracks each, one-sided test, nominal 1%):

| No-edge returns | n | Plain `SR·sqrt(n)` rejects | Moment-adjusted (eq 11) rejects |
|---|---|---|---|
| Negative skew (−2, exponential) | 60 | 3.3% | 1.1% |
| Negative skew (−2, exponential) | 250 | 1.8% | 0.8% |
| Heavier negative skew (lognormal) | 250 | 2.6% | 1.1% |
| Positive skew (+2, exponential) | 60 | 0.3% | 1.4% |
| Positive skew (+2, exponential) | 250 | 0.5% | 1.2% |
| Heavier positive skew (lognormal) | 250 | 0.3% | 1.4% |

At the nominal 0.1% level the plain version rejects about 4 to 17 times too often for negatively skewed returns ("many small wins, rare big loss", the typical retail trap). The adjusted version stays between 0.7 and 2.8 times nominal. Taking the smaller of the two z-values is the conservative choice.

**Use it?** Yes, as the source of `z` and for MinTRL. Do not label PSR "probability of skill", although the paper does (p9).

**Test data.** Full skew/kurtosis vectors: A.3 (p20), Fig 16 (p42). All 220 cells of the MinTRL tables (Figs 8-11, pp37-38) reproduce. The daily table used **252** days; 250 fails on two cells.

## 2. Deflated Sharpe ratio

Bailey & López de Prado (2014). [Author PDF, 31 July 2014](https://www.davidhbailey.com/dhbpapers/deflated-sharpe.pdf). Expected maximum also in [Pseudo-Mathematics](https://www.davidhbailey.com/dhbpapers/backtest-pseudo.pdf), eq 2.4 p9.

**Question.** Does the best of N tries beat what the best of N *worthless* tries would show on average?

**Inputs.** Winner's returns, N, and the variance of Sharpe ratios **across the trials**, V[SR].

**Formulas.**

```
SR0 = sqrt(V[SR]) · { (1-e)·Φ⁻¹(1 - 1/N) + e·Φ⁻¹(1 - 1/(N·exp(1))) },  e = 0.5772156649     eq 1, p8
DSR = PSR(SR0)                                                                             eq 2, p8
N_eff = ρ̄ + (1-ρ̄)·M        (ρ̄ = average correlation among M trials)                       eq 9, p14
MinBTL (years) ≈ (E[max_N] / target annual SR)² < 2·ln(N) / target²       Pseudo-Math eq 3.2, p11
```

Published example, reproduced: annual SR 2.5, 5 years daily (T=1250, 250 days), N=100, V=½ (annual), γ3=−3, γ4=10 gives SR0=0.1132 daily and **DSR=0.9004**; N=46 gives 0.9505; normal returns with N=88 give 0.9505 (p10). With 5 years of data and more than **45** independent tries, a best annual Sharpe of 1 is expected from pure luck (Pseudo-Math p11).

**When it breaks.**
- **V[SR] is needed** and a user with one track record cannot supply it. The fallback V = 1/T (pure sampling noise) is a guess about their search.
- **DSR > 0.95 is not a 5% test.** The bar is the expected maximum *plus* 1.645 standard errors. With V=1/T, the best of N no-edge versions passes with probability 0.6% at N=10, 0.15% at N=100, 0.05% at N=1000 (computed here). It is much stricter than the label suggests.
- Undefined at N=1. The approximation is below the exact value at N=2 (0.52 against 0.56), 2.3% above at N=10, 0.9% above at N=100 (computed here).
- **Effective N, eq 9, is crude.** For 1,000 versions with pairwise correlation 0.5 it gives N_eff=500. The true expected maximum of such a set equals that of about **54** independent ones; at correlation 0.9, about 4 rather than 101 (computed here).
- **Double discounting.** Correlated trials already have a small cross-sectional V[SR]. Shrinking N as well discounts twice.

**Use it?** Show `SR0` as "what the best of N worthless versions would typically show". Show DSR only as a secondary, correctly described number.

## 3. PBO via CSCV

Bailey, Borwein, López de Prado, Zhu. [Author PDF](https://www.davidhbailey.com/dhbpapers/backtest-prob.pdf)

**Question.** How often does picking the in-sample best give a below-median version out of sample? This is about the *selection process*, not about whether the winner is profitable.

**Inputs.** The T×N matrix of synchronous returns of **every** version tried.

**Algorithm 2.3 (pp11-12).**
1. Form M (T×N). Split the rows into S (even) equal, disjoint, contiguous blocks.
2. For each of the C(S, S/2) ways to choose S/2 blocks: join the chosen blocks **in original order** as the training set J, and the rest as the test set J̄.
3. Compute each version's performance on J. Let n* be the best.
4. Compute performance on J̄. Let r be the rank of n* there (1 = worst, N = best) and ω = r/(N+1).
5. Logit λ = ln( ω / (1−ω) ).
6. PBO = share of combinations with λ ≤ 0.

**S.** The paper calls S=16 reasonable in most cases (pp21-22). **Misprint:** it gives 12,780 combinations for S=16, twice; the right number is C(16,8) = **12,870**. In a browser S=16 is cheap: precompute block sums of r and r² and add them up.

**When it breaks (pp23-25 and our notes).**
- Leaving out discarded versions biases PBO downwards.
- If all versions are equally good, or all share one edge, PBO is near 50% or above even though the edge is real. **High PBO is not evidence of no edge.**
- Needs many versions; with N of 2 to 5 the rank is too coarse.
- The combinations overlap heavily, so the paper's error bound (<0.0045) is not an honest error bar.
- The paper says a uniform ω gives roughly standard normal logits. It is a logistic distribution, with sd 1.81.
- Block edges cut through autocorrelation and regimes.

**Use it?** Yes, only with a full variant matrix of about 10 or more. Wording: "In X% of splits, the version that looked best on one half was below average on the other half."

## 4. White's Reality Check and Hansen's SPA

White (2000), [PDF](https://www.ssc.wisc.edu/~bhansen/718/White2000.pdf). Hansen (2005), [PDF](https://cdr.lib.unc.edu/downloads/zp38wf793).

**Question.** Could the best of these m versions look this good if none beats the benchmark?

**Inputs.** Synchronous performance differences d_{k,t} (version minus benchmark or cash) for all m versions.

**Reality Check** (pp1109-1110): V = max_k √n·f̄_k. For each resample V* = max_k √n·(f̄*_k − f̄_k). p = share of V* > V.

**SPA** (p367, p372):

```
T_SPA = max( max_k √n·d̄_k / ω̂_k , 0 )
Consistent recentering:
  μ̂ᶜ_k = d̄_k · 1{ √n·d̄_k/ω̂_k ≤ -sqrt(2·ln ln n) }
  Z*_{k,b,t} = d*_{k,b,t} - g_c(d̄_k),   g_c(x) = x · 1{ x ≥ -sqrt( (ω̂²_k/n)·2·ln ln n ) }
Bounds: lower g_l(x) = max(0,x);  upper g_u(x) = x (same null as the Reality Check)
T*_b = max( max_k √n·Z̄*_{k,b} / ω̂_k , 0 );   p = share of T*_b > T_SPA
ω̂²_k = γ̂_0 + 2·Σ_{i=1}^{n-1} κ(n,i)·γ̂_i
κ(n,i) = ((n-i)/n)·(1-q)^i + (i/n)·(1-q)^(n-i)     (q = 1/mean block length)
```

In plain terms: clearly bad versions are left at their own bad mean, so padding the list with junk cannot rescue or sink the winner.

**Why SPA over the Reality Check.** In Hansen's example, studentising lifts power from about 15% to 53% (p368). Irrelevant bad models drive the Reality Check p-value towards 1: in his inflation study SPA_c = 0.100 against RC = 0.963 for the same data (Table 6).

**When it breaks.** Needs all versions, including the discarded ones. Slight over-rejection in small samples (about 6% for a nominal 5% at n=200, m=100). Needs a sensible block length. ln ln n needs n ≥ 3. A tiny ω̂ (a version that hardly trades) blows up the statistic, so drop such versions.

**Use it?** SPA_c yes, showing the l/u bounds as a range. 1,000 or more resamples. Property test: p_l ≤ p_c ≤ p_u.

## 5. Haircut Sharpe and the t > 3 rule

Harvey & Liu (2015), "Backtesting", [PDF](https://people.duke.edu/~charvey/Research/Published_Papers/P120_Backtesting.PDF). Harvey, Liu & Zhu (2016), [PDF](https://people.duke.edu/~charvey/Research/Published_Papers/P118_and_the_cross.PDF).

**Question.** What single-test Sharpe has the same significance as this one after allowing for N tests?

**Formulas.**

```
t = SR_annual·sqrt(Y);  p = two-sided p-value (Student t, T-1 df)
Independent tests:  p_M = 1 - (1-p)^N                 eq 4, p14
Bonferroni:         p_M = min(1, N·p)
Holm:               p_(i) = max_{j≤i} min(1, (M-j+1)·p_(j))
BHY:                p_(i) = min_{j≥i} min(1, M·c(M)/j · p_(j)),   c(M) = Σ 1/j
HSR = t⁻¹(p_M) / sqrt(Y);  haircut = 1 - HSR/SR
```

Published example, reproduced: SR 0.75, 20 years, N=200: p 0.0008 becomes 0.15, HSR 0.32, about 60% haircut (p14).

**Problems found.**
- Exhibit 1 (p19), momentum: the adjusted p is printed 1.60e-5 for both N=50 and N=100. Correct: **1.60e-4 and 3.20e-4**. The printed haircuts match the correct values.
- The six-p-value BHY example (pp15-16) starts from the *unscaled* largest p-value. Standard Benjamini-Yekutieli multiplies it by c(M), which turns the last two results from 0.06 into 0.132 and 0.147. Use the standard version.
- The exhibits mix distributions: Exhibits 1 and 5 use Student t, the text example on p14 and Exhibit 4 match the normal.

**When it breaks.** Holm and BHY need the p-values of all *other* tests. For a user with one strategy, the authors simulate them from a model of academic equity factors; we should not pass that off as the user's own search. Assumes independence for eq 4; Bonferroni is valid under any dependence but harsh.

**The t > 3 rule.** HLZ get 3.78 by Bonferroni for 316 published factors (2012), and about 2.8 to 3.4 with false-discovery control (pp24, 28). It is about *academic factor research as a whole*. It is not a universal bar and should not be used for a retail user's N.

**Use it?** Optionally show the Šidák/Bonferroni haircut as an explainer. Not as the verdict.

## 6. Stationary bootstrap and automatic block length

Politis & Romano (1994): full text not accessible; algorithm taken from White (2000) p1104 and Hansen (2005) pp371-372. Politis & White (2004), [revised PDF](https://www.math.ucsd.edu/~politis/SBblock-revER.pdf). Patton, Politis & White (2009) **correction**, [PDF](https://bashtage.github.io/kevinsheppard.com/files/teaching/mfe/advanced-econometrics/Pattonpolitiswhite.pdf).

**Question.** What spread would the statistic show on another history with similar short-range dependence?

**Resampling.** Start at a random index. At each step, with probability q jump to a new random index, otherwise take the next one, wrapping at the end. Mean block length is 1/q.

**Block length.**

```
b_SB = ( 2·Ĝ² / D̂_SB )^(1/3) · N^(1/3)                         2004 eq 9
Ĝ    = Σ_{k=-M}^{M} λ(k/M)·|k|·R̂(k),   ĝ(0) = Σ λ(k/M)·R̂(k)
D̂_SB = 2·ĝ(0)²        <- CORRECTED (2009). Circular bootstrap: D̂_CB = (4/3)·ĝ(0)²
λ(t) = 1 for |t| ≤ ½;  2(1-|t|) for ½ < |t| ≤ 1;  0 otherwise
M = 2·m̂, m̂ = smallest positive integer with |ρ̂(m̂+k)| < 2·sqrt(log10(N)/N) for k = 1..K_N
K_N = max(5, sqrt(log10 N))                                    2004 p8 footnote 3
```

**Trap.** The 2004 Table 1 is wrong (12.00 where 11.47 is right). It is stored as `superseded`: code must not reproduce it. The corrected table also has a small misprint: b_CB for ρ=−0.4, N=800 is printed 10.23, and its own formula gives 10.29.

**When it breaks.** Cannot create events that are not in the sample; destroys long-range dependence and regimes; the estimated block length is noisy (RMSE ratio 0.25 to 0.94 in the 2009 Tables 2-3). It is tuned for the variance of a **mean**, so for a Sharpe ratio also check the block length of the squared returns. Clamp to [1, about 3·sqrt(N)] (a common software convention, not from the papers).

**Use it?** Yes, seeded so results are repeatable.

## 7. Autocorrelation: Lo (2002) and HAC errors

Lo (2002), [PDF](https://traders.studentorg.berkeley.edu/papers/The-Statistics-of-Sharpe-Ratios.pdf). Lazarus, Lewis, Stock & Watson (2018), [author PDF](https://discovery.ucl.ac.uk/id/eprint/10160486/1/har_JBES_v8.pdf).

**Question.** How should a Sharpe be annualised, and how uncertain is it, when returns are autocorrelated?

**Formulas.**

```
SE_iid(SR) = sqrt( (1 + SR²/2) / T )                               eq 9
η(q) = q / sqrt( q + 2·Σ_{k=1}^{q-1} (q-k)·ρ_k ),  SR(q) = η(q)·SR   eq 20
HAC for the Sharpe (delta method; reduces to eq 8 of section 1 for iid data):
  x_t = (r_t-μ)/σ;  ψ_t = x_t - (SR/2)·(x_t² - 1)
  Var(SR) = [ γ̂_0(ψ) + 2·Σ_{j=1}^{S-1} (1 - j/S)·γ̂_j(ψ) ] / T
```

√12 instead of η overstated one mortgage-backed fund's annual Sharpe by 65% (4.03 against 2.44, pp44-45). All of Lo's Tables 1-3 reproduce (388 cells). **Misprint:** the Fig 1 curve labels for ρ are swapped; positive autocorrelation gives the *lowest* curve, as Table 2 shows.

**Small samples.** Newey-West with textbook settings over-rejects. LLSW Table 1 (T=200, nominal 5%):

| Procedure | ρ=0.3 | ρ=0.5 | ρ=0.7 |
|---|---|---|---|
| Textbook NW, S=0.75·T^(1/3), normal critical values | 8.8% | 11.4% | 18.0% |
| NW, S=1.3·√T, fixed-b critical values | 6.7% | 7.9% | 10.8% |
| EWC, ν=0.4·T^(2/3) cosine terms, Student-t with ν df | 6.2% | 7.1% | 9.7% |

Even with **zero** autocorrelation, S=1.3√T with ordinary *normal* critical values rejects about 8% (computed here, T=200). The long bandwidth is only valid with its own critical values.

**Use it?** Yes. EWC is the simplest correct option in a browser because it uses a plain Student t. Convert the result to a normal-equivalent z with z = Φ⁻¹(F_t,ν(t)). If trades overlap or marks are stale, work with weekly or monthly returns. HAC does not repair stale prices.

---

## 8. What prior is defensible?

**Every number below comes from institutions, academics or whole-market data. None measures "share of ideas typed into a retail backtester that have a real edge". The mapping is weak and the UI must say so.**

| Source | Population | Finding |
|---|---|---|
| [HLZ 2016](https://people.duke.edu/~charvey/Research/Published_Papers/P118_and_the_cross.PDF) Table 5, p34 | Academic equity factors, including an estimate of unpublished ones | No-edge share 40% (ρ=0) to 84% (ρ=0.8), up to 92% if more tests are missing. Real factors average 6.6%/yr at 15% vol: **annual Sharpe 0.44**, before costs. About 70% of real ones are below 0.5 (p36) |
| [Harvey & Liu, False (and Missed) Discoveries](https://arxiv.org/pdf/2006.04269) pp8, 20 | 484 CAPIQ strategies; 18,113 data-mined anomalies | 22.1% have t>2, which the authors read as a real share probably below 22%. Among the 18,113 mined, only 5.5% have t>2, about what no edge at all would give |
| [Chen](https://arxiv.org/pdf/2206.15365); [Chen & Zimmermann](https://arxiv.org/pdf/2209.13623) | Published stock predictors | The optimistic side: false discoveries at most 25%, refined 9%; shrinkage 10-15%. These are *published* findings, not raw tries |
| [Chen & Lim](https://arxiv.org/pdf/2204.10275) pp3-5 | Same literature | False share among published ≤22% at 95% confidence, but the no-edge share among *tried* ideas is anywhere from 0% to 70%: **barely identified even with the best data** |
| [McLean & Pontiff 2016](https://gwern.net/doc/economics/2016-mclean.pdf) p1 | 97 published predictors | Returns 26% lower out of sample, 58% lower after publication |
| [Wiecki et al. 2016](https://c.mql5.com/forextsd/forum/208/All%20that%20Glitters%20Is%20Not%20Gold%20-%20Comparing%20Backtest%20and%20Out-of-Sample%20Performance%20on%20a%20Large%20Cohort%20o.pdf) (third-party copy) p1, p5 | 888 Quantopian algorithms: the **closest** to our users | Backtest Sharpe barely predicts out-of-sample Sharpe (R²=0.02). More backtesting went with a larger shortfall |
| Suhonen, Lennkh & Perez 2017 (**abstract only**) | 215 bank-sold strategies | Median 73% Sharpe loss from backtest to live; more than 30 points worse for the most complex |
| [Barber, Lee, Liu & Odean, May 2011 draft](https://faculty.haas.berkeley.edu/odean/papers/Day%20Traders/Day%20Trading%20Skill%20110523.pdf) p4 and results | About 360,000 Taiwanese day traders a year | About 13-15% profit net of fees in a given year; **under 1%** (about 1,000) predictably do. The published 2014 version has different effect sizes |
| Chague, De-Losso & Giovannetti 2019 (**abstract only**) | Brazilian futures day traders who persisted over 300 days | 97% lost money; 0.4% earned more than a bank teller |

**Recommendation.**
- Default **π = 0.1**, slider from 0.01 to 0.5. Academic evidence would allow more and retail trader evidence supports 0.01 or less. 0.1 is a judgement between them, not an estimate.
- Half-normal(1) for real annual Sharpe has mean 0.80 and median 0.67. That is **generous** against HLZ's 0.44 average, which corresponds to scale 0.55. Use scale **0.5** as default, or show both. For costly high-turnover retail strategies even that is before costs.

## 9. The wording trap

A p-value, PSR or DSR is P(data this good | no edge). Users want P(no edge | data). Going from one to the other needs a prior.

- ASA Statement (2016), Principle 2: "P-values do not measure the probability that the studied hypothesis is true, or the probability that the data were produced by random chance alone" ([PDF](https://www.stat.berkeley.edu/%7Ealdous/Real_World/ASA_statement.pdf), p131). Principle 4 asks for the number of hypotheses explored to be disclosed (p132).
- Greenland et al. (2016), *Eur J Epidemiol* 31:337-350, lists this among common misreadings. Not accessible to us, so do not quote it without checking.
- **The source papers fall into the trap.** The DSR paper turns DSR=0.90 into "only a 90% chance that the true SR ... is greater than zero" (p10). Pseudo-Mathematics says a PSR-Stat of 2.83 "implies a less than 1% probability that the true Sharpe ratio is below 0" (pp25-26), about a series it *built* as a random walk.

How big the gap is (computed here; 5 years, half-normal(1), π=0.1):

| Observed annual Sharpe | z | PSR(0), normal returns | P(no edge), N=1 | N=10 | N=100 | N=1000 |
|---|---|---|---|---|---|---|
| 1.0 | 2.24 | 98.7% | 58% | 94% | 99% | >99% |
| 1.5 | 3.35 | 99.96% | 9% | 52% | 92% | 99% |
| 2.0 | 4.47 | >99.99% | 0.3% | 3% | 23% | 75% |

**Never write:** "98.7% chance this is skill", "p = 0.01, so 1% chance of luck", "DSR 0.95 = 95% real".
**Fine:** "A strategy with no edge would look this good about 1 time in 80."

---

## 10. Critique of the proposed verdict model

### 10.1 The algebra is right, under its assumptions

With H0 "all N versions null" and H1 "exactly one real, θ ~ half-normal(s)", the null, wrong-winner and right-winner terms are all correct. It simplifies to:

```
P(no edge | z,N) = A / (A + π·Φ(z)·B(z)),   A = (1-π)·N·Φ(z) + π·(N-1)·G(z)

τ = s·sqrt(Y)
B(z) = g(z)/φ(z) = 2/sqrt(1+τ²) · exp( z²τ² / (2(1+τ²)) ) · Φ( z·τ/sqrt(1+τ²) )
G(z) = ∫_0^∞ Φ(z - τx)·2φ(x) dx        (one Simpson integral; ~900 steps over 0..9)
```

This form avoids Φ^(N-1) and stays stable for large N. Direct simulation agrees: 3 million draws per case near the crossing gave 9.9% ± 0.3 against a predicted 10.5% (N=10, π=0.1), 10.4 ± 0.2 against 10.5 (N=10, π=0.2), 10.4 ± 0.3 against 10.3 (N=1), 10.1 ± 0.4 against 10.8 (N=100). P falls monotonically in z over the tested range of −3 to 8.

Reading aid: for large z the odds of a real edge are close to **π·B(z) / ((1−π)·N)**. N versions divide the evidence by N, like Bonferroni.

### 10.2 Crossing table: where P(no edge) falls to 10%

5 years of data. Annual Sharpe = z/√5.

| N tried | π | z, half-normal scale 1 (as proposed) | Annual Sharpe | z, scale 0.5 (closer to evidence) | Annual Sharpe |
|---|---|---|---|---|---|
| 1 | 0.1 | **3.32** | 1.49 | 3.85 | 1.72 |
| 1 | 0.2 | **3.02** | 1.35 | 3.45 | 1.54 |
| 10 | 0.1 | **4.10** | 1.83 | 4.84 | 2.16 |
| 10 | 0.2 | **3.88** | 1.73 | 4.57 | 2.04 |
| 100 | 0.1 | **4.72** | 2.11 | 5.63 | 2.52 |
| 100 | 0.2 | **4.54** | 2.03 | 5.41 | 2.42 |
| 1000 | 0.1 | **5.28** | 2.36 | 6.33 | 2.83 |
| 1000 | 0.2 | **5.12** | 2.29 | 6.13 | 2.74 |

Other record lengths (π=0.1, scale 1), as z / annual Sharpe:

| Years | N=1 | N=10 | N=100 | N=1000 |
|---|---|---|---|---|
| 1 | 4.02 / 4.02 | 5.08 / 5.08 | 5.92 / 5.92 | 6.65 / 6.65 |
| 3 | 3.42 / 1.98 | 4.26 / 2.46 | 4.93 / 2.84 | 5.52 / 3.18 |
| 10 | 3.28 / 1.04 | 4.00 / 1.27 | 4.59 / 1.45 | 5.12 / 1.62 |
| 20 | 3.31 / 0.74 | 3.99 / 0.89 | 4.56 / 1.02 | 5.06 / 1.13 |

Crossing z at N=1 for other priors: π=0.01: 4.10; 0.05: 3.58; 0.5: 2.41.

### 10.3 Corrections needed

1. **Held-out data must be combined inside the θ integral.** Multiplying g(z1)·g(z2) treats the two periods as having *different* true Sharpes. Correct closed form: keep Φ(z1) and G(z1), and replace B(z1) by B evaluated at the pooled value with Y = Y1+Y2:

   ```
   z_p = ( z1·sqrt(Y1) + z2·sqrt(Y2) ) / sqrt(Y1+Y2)
   ```

   Example (N=100, π=0.1, z1=3 over 5 years, 2 held-out years): before 96.6%; after z2 = −1, 0, 1, 2: 99.6%, 98.8%, 95.7%, 82.5%. The wrong product gives 98.8%, 98.0%, 95.7%, 87.2%. Valid only if one version was fixed before looking and the data was looked at once.

2. **"Exactly one real version" is the assumption that matters most.** Nearby parameter settings usually share an edge or share none. With N=100, π=0.1 and z=3 (computed here):

   | Assumption | P(no edge) |
   |---|---|
   | Exactly one of 100 independent versions is real (proposed) | 97% |
   | All 100 share the edge, results 0.9 correlated | 55% |
   | Each version independently real with probability 0.1 (N drops out) | 21% |

   The last row is why "per idea" must be explicit: with a *per-version* prior there is no N penalty at all. The proposed version is the cautious one. For correlated variants it overstates luck. If the shared edge holds, crossings at correlation 0.9 are z = 3.70, 3.97, 4.19 for N = 10, 100, 1000, not 4.10, 4.72, 5.28.
   **Fix:** use an effective N. With variant data, choose N_eff so that the expected maximum of N_eff independent normals matches the simulated expected maximum under the variants' correlation matrix (not eq 9 of the DSR paper). Without variant data, show a range between "all near-copies" and "all different".

3. **Use all variants when available.** Conditioning only on the winner throws information away. With independent versions and exactly one real: P(version i real | all z) = (π/N)·B(z_i) / [ (1−π) + (π/N)·Σ_j B(z_j) ].

4. **The standard error decides everything at z of 4 to 5.** Use the moment-adjusted or HAC version, never plain SR·√T (section 1). Even so, normal tails at 1-in-a-million levels are not credible for a few years of fat-tailed returns. Cap the display ("below 1%") and refuse a verdict under about 30 observations or a handful of trades.

5. **Scale 1 is generous.** See section 8; default to 0.5 or show both.

### 10.4 Is it honest to call it "chance it's luck under this assumption"?

Yes, **if the assumption is on screen next to the number**: the prior share, N, and that versions are treated as different ideas. Better wording:

> "If about 1 in 10 ideas like this has a real edge, and you tried 100 different versions, there is a 97% chance this one has none."

Always show the slider, and a prior-free companion: the evidence strength (Bayes factor), or "the best of 100 worthless versions would typically show a Sharpe of 1.1 over 5 years". Not honest: a bare "97% luck", or hiding that the number moves from 97% to 55% with one modelling choice.

### 10.5 Failure modes

- **Understated N**, the most likely failure. Users forget discarded versions; ideas copied from others carry unseen trials. Offer "I don't know" with a range.
- **"No edge" is not "not worth trading".** H1 contains tiny edges. Show the shrunk expected Sharpe: at 5 years, scale 1, N=1, an observed 1.5 implies about 1.25 *if* real. The winner's curse makes it lower for large N.
- **Bad backtests.** Look-ahead, survivorship, missing costs and bad fills give a huge z and a confident "real edge". The model cannot see this. Say so on every result.
- **Edges that die.** It speaks about the past sample, not the future (McLean & Pontiff).
- **Beta counted as edge.** A long-only strategy in a bull market passes. Test returns over a benchmark, not over zero.
- **Negative true Sharpes.** After costs many null ideas lose on average. Treating them as exactly zero is mildly conservative.
- **Holdout peeking.** A second look makes it part of the search.
- **Optional stopping.** Trying versions until one looks good is covered only if N is honest.

---

## 11. What could not be accessed

- Politis & Romano (1994) full text (host unreachable). Algorithm taken from White and Hansen.
- Suhonen, Lennkh & Perez (2017): abstract only. Figures such as "1.20 against 0.31 median Sharpe" appear only in secondary sources and are left out above.
- Chague et al. (2019): abstract only.
- Newey & West (1987, 1994) originals. Formulas from Lo's Appendix A and LLSW.
- Barber et al. (2014) published version: used the May 2011 draft.
- Greenland et al. (2016): blocked at both hosts tried.
- Several papers are author versions, so page numbers may differ from the journal. Data behind White, Hansen and the PBO cases is not published, so those results cannot be recomputed.
