from datetime import date, timedelta


def last_sunday(year, month):
    end = date(year, month, 31)
    return end - timedelta(days=(end.weekday() + 1) % 7)


def season(day):
    y = day.year
    if day < last_sunday(y, 3):
        return f"b{(y - 1) % 100:02}"
    letter = "a" if day < last_sunday(y, 10) else "b"
    return f"{letter}{y % 100:02}"


def previous(code):
    return "a" + code[1:] if code[0] == "b" else f"b{(int(code[1:])-1)%100:02}"
