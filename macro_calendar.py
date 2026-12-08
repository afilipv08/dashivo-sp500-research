"""US macro calendar: the release days that move the market, copied from the official schedules.

Sources (checked 08.12.2026): the Office of Management and Budget "Schedule of Release Dates for Principal Federal
Economic Indicators" for 2026 and 2027, and the Federal Reserve's FOMC calendar. The dates are fixed here instead of
downloaded on every build: the Bureau of Labor Statistics blocks automated reads, and the schedules are published a year
ahead. Extend the lists when the 2028 schedules appear; the page warns when the list runs out.
"""
OMB_2026 = 'https://www.whitehouse.gov/wp-content/uploads/2025/09/pfei_schedule_release_dates_cy2026.pdf'
OMB_2027 = 'https://www.whitehouse.gov/wp-content/uploads/2026/10/FY2027-PFEI.pdf'
FOMC = 'https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm'

# one day number per month, January to December
MONTHLY = {
    'cpi': {2026: (13, 11, 11, 10, 12, 10, 14, 12, 11, 14, 10, 10), 2027: (13, 11, 10, 13, 12, 10, 14, 11, 14, 14, 10, 10)},
    'jobs': {2026: (9, 6, 6, 3, 8, 5, 2, 7, 4, 2, 6, 4), 2027: (8, 5, 5, 2, 7, 4, 2, 6, 3, 8, 5, 3)},
    'gdp': {2026: (29, 26, 27, 30, 28, 25, 30, 26, 30, 29, 25, 23), 2027: (28, 25, 31, 29, 27, 25, 29, 25, 30, 28, 24, 22)},
}
# second day of each meeting, when the decision is announced
FED = ('2026-01-28', '2026-03-18', '2026-04-29', '2026-06-17', '2026-07-29', '2026-09-16', '2026-10-28', '2026-12-09',
       '2027-01-27', '2027-03-17', '2027-04-28', '2027-06-09', '2027-07-28', '2027-09-15', '2027-10-27', '2027-11-17')


def events():
    out = [{'date': d, 'key': 'fed', 'url': FOMC} for d in FED]
    for key, years in MONTHLY.items():
        for year, days in years.items():
            url = OMB_2026 if year == 2026 else OMB_2027
            out += [{'date': f'{year}-{month:02d}-{day:02d}', 'key': key, 'url': url} for month, day in enumerate(days, 1)]
    return sorted(out, key=lambda e: (e['date'], e['key']))
