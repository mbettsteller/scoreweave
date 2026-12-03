import { d as registerChainEffect, ai as getFrequencyFromValue, a0 as getWorklet, v as registerWorklet } from '../chunks/dspworklet-CtS_rPTl.mjs';

const workletUrl = "data:text/javascript;base64,KGZ1bmN0aW9uKCl7InVzZSBzdHJpY3QiO2Z1bmN0aW9uIGcoaSx0KXtpZih0fHwodD0iYXNzZXJ0aW9uIGZhaWxlZCIpLCFpKXRocm93IG5ldyBFcnJvcih0KX1mdW5jdGlvbiBBKGksdCxzKXtyZXR1cm4gaTw9MD90Omk+PTE/czp0K2kqKHMtdCl9ZnVuY3Rpb24gRShpLHQscyl7cmV0dXJuIGk8PXQ/MDppPj1zPzE6cz09PXQ/MDooaS10KS8ocy10KX1mdW5jdGlvbiBPKGksdCl7cmV0dXJuIGk8dD8oaS89dCxpK2ktaSppLTEpOmk+MS10PyhpPShpLTEpL3QsaSppK2kraSsxKTowfWZ1bmN0aW9uIFQoaSl7cmV0dXJuIE1hdGguZmxvb3IoaSk9PT1pfWZ1bmN0aW9uIEMoaSl7cmV0dXJuIFQoaSkmJmk+MH1mdW5jdGlvbiBfKGksdCl7dD1NYXRoLm1pbihNYXRoLm1heCh0LDApLDEpLHQtPS4wMTt2YXIgcz0yKnQvKDEtdCksZT0oMStzKSppLygxK3MqTWF0aC5hYnMoaSkpO3JldHVybiBlfWZ1bmN0aW9uIFMoaSx0LHMpe3JldHVybiBpPj0xP3M6dCtpKihzLXQpfWZ1bmN0aW9uIHkoKXt0aGlzLnN0YXRlPSJvZmYiLHRoaXMuc3RhcnRUaW1lPTAsdGhpcy5zdGFydFZhbD0wfXkucHJvdG90eXBlLmV2YWw9ZnVuY3Rpb24oaSx0LHMsZSxoLGEpe3N3aXRjaCh0aGlzLnN0YXRlKXtjYXNlIm9mZiI6cmV0dXJuIHQ+MCYmKHRoaXMuc3RhdGU9ImF0dGFjayIsdGhpcy5zdGFydFRpbWU9aSx0aGlzLnN0YXJ0VmFsPTApLDA7Y2FzZSJhdHRhY2siOntsZXQgbj1pLXRoaXMuc3RhcnRUaW1lO3JldHVybiBuPnM/KHRoaXMuc3RhdGU9ImRlY2F5Iix0aGlzLnN0YXJ0VGltZT1pLDEpOlMobi9zLHRoaXMuc3RhcnRWYWwsMSl9Y2FzZSJkZWNheSI6e2xldCBuPWktdGhpcy5zdGFydFRpbWUsbD1TKG4vZSwxLGgpO3JldHVybiB0PD0wPyh0aGlzLnN0YXRlPSJyZWxlYXNlIix0aGlzLnN0YXJ0VGltZT1pLHRoaXMuc3RhcnRWYWw9bCxsKTpuPmU/KHRoaXMuc3RhdGU9InN1c3RhaW4iLHRoaXMuc3RhcnRUaW1lPWksaCk6bH1jYXNlInN1c3RhaW4iOnJldHVybiB0PD0wJiYodGhpcy5zdGF0ZT0icmVsZWFzZSIsdGhpcy5zdGFydFRpbWU9aSx0aGlzLnN0YXJ0VmFsPWgpLGg7Y2FzZSJyZWxlYXNlIjp7bGV0IG49aS10aGlzLnN0YXJ0VGltZTtpZihuPmEpcmV0dXJuIHRoaXMuc3RhdGU9Im9mZiIsMDtsZXQgbD1TKG4vYSx0aGlzLnN0YXJ0VmFsLDApO3JldHVybiB0PjAmJih0aGlzLnN0YXRlPSJhdHRhY2siLHRoaXMuc3RhcnRUaW1lPWksdGhpcy5zdGFydFZhbD1sKSxsfX10aHJvdyJpbnZhbGlkIGVudmVsb3BlIHN0YXRlIn07ZnVuY3Rpb24gdygpe3RoaXMuczA9MCx0aGlzLnMxPTB9dy5wcm90b3R5cGUuYXBwbHk9ZnVuY3Rpb24oaSx0LHMpe2coIWlzTmFOKGkpLCJOYU4gdmFsdWUgZmVkIGluIFR3b1BvbGVGaWx0ZXIiKSx0PU1hdGgubWluKHQsMSkscz1NYXRoLm1heChzLDApO3ZhciBlPU1hdGgucG93KC41LCgxLXQpLy4xMjUpLGg9TWF0aC5wb3coLjUsKHMrLjEyNSkvLjEyNSksYT0xLWgqZSxuPXRoaXMuczAsbD10aGlzLnMxO3JldHVybiBuPWEqbi1lKmwrZSppLGw9YSpsK2UqbixpPWwsdGhpcy5zMD1uLHRoaXMuczE9bCxpfTtsZXQgaz1jbGFzcyBQe2NvbnN0cnVjdG9yKHQscyl7dGhpcy5zYW1wbGVSYXRlPXQscz90aGlzLmJ1ZmZlcj1zLnNsaWNlKDApOih0aGlzLmJ1ZmZlcj1uZXcgRmxvYXQzMkFycmF5KDEwKnQpLHRoaXMuYnVmZmVyLmZpbGwoMCkpLHRoaXMud3JpdGVJZHg9MCx0aGlzLnJlYWRJZHg9MH1yZXNldCgpe3RoaXMuYnVmZmVyLmZpbGwoMCksdGhpcy53cml0ZUlkeD0wLHRoaXMucmVhZElkeD0wfWNsb25lKCl7Y29uc3QgdD1uZXcgUCh0aGlzLnNhbXBsZVJhdGUsdGhpcy5idWZmZXIpO3JldHVybiB0LndyaXRlSWR4PXRoaXMud3JpdGVJZHgsdC5yZWFkSWR4PXRoaXMucmVhZElkeCx0fXdyaXRlKHQscyl7dGhpcy53cml0ZUlkeD0odGhpcy53cml0ZUlkeCsxKSV0aGlzLmJ1ZmZlci5sZW5ndGgsdGhpcy5idWZmZXJbdGhpcy53cml0ZUlkeF09dDtsZXQgZT1NYXRoLm1pbihNYXRoLmZsb29yKHRoaXMuc2FtcGxlUmF0ZSpzKSx0aGlzLmJ1ZmZlci5sZW5ndGgtMSk7dGhpcy5yZWFkSWR4PXRoaXMud3JpdGVJZHgtZSx0aGlzLnJlYWRJZHg8MCYmKHRoaXMucmVhZElkeCs9dGhpcy5idWZmZXIubGVuZ3RoKX1yZWFkKCl7cmV0dXJuIHRoaXMuYnVmZmVyW3RoaXMucmVhZElkeF19fTtjb25zdCBNPTEvNDhlMyx2PTI0LE49di80O2NsYXNzIG97Y29uc3RydWN0b3IodCxzLGUsaCl7dGhpcy5ub2RlSWQ9dCx0aGlzLnN0YXRlPXMsdGhpcy5zYW1wbGVSYXRlPWUsdGhpcy5zYW1wbGVUaW1lPTEvZSx0aGlzLnNlbmQ9aH19Y2xhc3MgRCBleHRlbmRzIG97Y29uc3RydWN0b3IodCxzLGUsaCl7c3VwZXIodCxzLGUsaCksdGhpcy5lbnY9bmV3IHl9dXBkYXRlKHQscyxlLGgsYSxuKXtyZXR1cm4gdGhpcy5lbnYuZXZhbCh0LHMsZSxoLGEsbil9fWNsYXNzIFYgZXh0ZW5kcyBve2NvbnN0cnVjdG9yKHQscyxlLGgpe3N1cGVyKHQscyxlLGgpLHRoaXMucGhhc2U9MH11cGRhdGUodCl7bGV0IHM9dip0LzYwLGU9LjU7cmV0dXJuIHRoaXMucGhhc2UrPXRoaXMuc2FtcGxlVGltZSpzLHRoaXMucGhhc2UlMTxlPzE6LTF9fWNsYXNzIHEgZXh0ZW5kcyBve2NvbnN0cnVjdG9yKHQscyxlLGgpe3N1cGVyKHQscyxlLGgpLHRoaXMuaW5TZ249ITAsdGhpcy5vdXRTZ249ITAsdGhpcy5jbG9ja0NudD0wfXVwZGF0ZSh0LHMpe2xldCBlPXQ+MDtyZXR1cm4gdGhpcy5pblNnbiE9ZSYmKHRoaXMuY2xvY2tDbnQrKyx0aGlzLmNsb2NrQ250Pj1zJiYodGhpcy5jbG9ja0NudD0wLHRoaXMub3V0U2duPSF0aGlzLm91dFNnbikpLHRoaXMuaW5TZ249ZSx0aGlzLm91dFNnbj8xOi0xfX1jbGFzcyBMIGV4dGVuZHMgb3tjb25zdHJ1Y3Rvcih0LHMsZSxoKXtzdXBlcih0LHMsZSxoKSx0aGlzLmluU2duPSExfXVwZGF0ZSh0LHMpe2xldCBlPXM+MDtyZXR1cm4gZSYmdGhpcy5pblNnbiE9ZSYmdGhpcy5zZW5kKHt0eXBlOiJDTE9DS19QVUxTRSIsbm9kZUlkOnRoaXMubm9kZUlkLHRpbWU6dH0pLHRoaXMuaW5TZ249ZSwwfX1jb25zdCB4PW5ldyBNYXA7Y2xhc3MgRiBleHRlbmRzIG97Y29uc3RydWN0b3IodCxzLGUsaCl7c3VwZXIodCxzLGUsaCk7Y29uc3QgYT1zLmlucHV0c1syXTthJiZ4LmhhcyhhKT90aGlzLmRlbGF5PXguZ2V0KGEpLmNsb25lKCk6dGhpcy5kZWxheT1uZXcgayhlKSxhJiZ4LnNldChhLHRoaXMuZGVsYXkpfXVwZGF0ZSh0LHMpe3JldHVybiB0aGlzLmRlbGF5LndyaXRlKHQscyksdGhpcy5kZWxheS5yZWFkKCl9fWNsYXNzIFIgZXh0ZW5kcyBve2NvbnN0cnVjdG9yKHQscyxlLGgpe3N1cGVyKHQscyxlLGgpfXVwZGF0ZSh0LHMpe3JldHVybiBfKHQscyl9fWNsYXNzIEIgZXh0ZW5kcyBve2NvbnN0cnVjdG9yKHQscyxlLGgpe3N1cGVyKHQscyxlLGgpLHRoaXMudmFsdWU9MCx0aGlzLnRyaWdTZ249ITF9d3JpdGUodCxzKXshdGhpcy50cmlnU2duJiZzPjAmJih0aGlzLnZhbHVlPXQpLHRoaXMudHJpZ1Nnbj1zPjB9cmVhZCgpe3JldHVybiB0aGlzLnZhbHVlfXVwZGF0ZSh0LHMpe3JldHVybiB0aGlzLndyaXRlKHQscyksdGhpcy5yZWFkKCl9fWNsYXNzIEd7Y29uc3RydWN0b3IoKXt0aGlzLnZhbHVlPTB9dXBkYXRlKHQpe3JldHVybiB0aGlzLnZhbHVlPXQsdGhpcy52YWx1ZX19Y29uc3QgVT0zNDA7bGV0IEk9MDtjbGFzcyBqe2NvbnN0cnVjdG9yKCl7dGhpcy5jaD1JLHRoaXMuc3RhcnRfc2VlZD1VKih0aGlzLmNoKzEpPj4+MCx0aGlzLnN0YXRlPXRoaXMuc3RhcnRfc2VlZCx0aGlzLnZhbHVlPTAsdGhpcy5hPTE2NjQ1MjUsdGhpcy5jPTEwMTM5MDQyMjMsdGhpcy5tYXNrPTE2Nzc3MjE1LHRoaXMuc2NhbGU9MS8oMTw8MjQpLEkrK311cGRhdGUodCxzKXtpZighdClyZXR1cm4gdGhpcy52YWx1ZTtzJiYodGhpcy5zdGF0ZT10aGlzLnN0YXJ0X3NlZWQpLHRoaXMuc3RhdGU9dGhpcy5zdGF0ZSp0aGlzLmErdGhpcy5jPj4+MDtjb25zdCBlPSh0aGlzLnN0YXRlJnRoaXMubWFzaykqdGhpcy5zY2FsZTtyZXR1cm4gdGhpcy52YWx1ZT1lKjItMSx0aGlzLnZhbHVlfX1jbGFzcyBLe2NvbnN0cnVjdG9yKCl7dGhpcy52YWx1ZT1NYXRoLnJhbmRvbSgpKjItMX11cGRhdGUodCl7cmV0dXJuIHQ/KHRoaXMudmFsdWU9TWF0aC5yYW5kb20oKSoyLTEsdGhpcy52YWx1ZSk6dGhpcy52YWx1ZX19Y2xhc3MgJHt1cGRhdGUodCl7cmV0dXJuIE1hdGgucmFuZG9tKCk8dCpNP01hdGgucmFuZG9tKCk6MH19Y2xhc3Mgentjb25zdHJ1Y3Rvcigpe3RoaXMub3V0PTB9dXBkYXRlKCl7bGV0IHQ9TWF0aC5yYW5kb20oKSoyLTE7cmV0dXJuIHRoaXMub3V0PSh0aGlzLm91dCsuMDIqdCkvMS4wMix0aGlzLm91dH19Y2xhc3MgSHtjb25zdHJ1Y3Rvcigpe3RoaXMuYjA9MCx0aGlzLmIxPTAsdGhpcy5iMj0wLHRoaXMuYjM9MCx0aGlzLmI0PTAsdGhpcy5iNT0wLHRoaXMuYjY9MH11cGRhdGUoKXtjb25zdCB0PU1hdGgucmFuZG9tKCkqMi0xO3RoaXMuYjA9Ljk5ODg2KnRoaXMuYjArdCouMDU1NTE3OSx0aGlzLmIxPS45OTMzMip0aGlzLmIxK3QqLjA3NTA3NTksdGhpcy5iMj0uOTY5KnRoaXMuYjIrdCouMTUzODUyLHRoaXMuYjM9Ljg2NjUqdGhpcy5iMyt0Ki4zMTA0ODU2LHRoaXMuYjQ9LjU1KnRoaXMuYjQrdCouNTMyOTUyMix0aGlzLmI1PS0uNzYxNip0aGlzLmI1LXQqLjAxNjg5ODtjb25zdCBzPXRoaXMuYjArdGhpcy5iMSt0aGlzLmIyK3RoaXMuYjMrdGhpcy5iNCt0aGlzLmI1K3RoaXMuYjYrdCouNTM2MjtyZXR1cm4gdGhpcy5iNj10Ki4xMTU5MjYscyouMTF9fWNsYXNzIFggZXh0ZW5kcyBve2NvbnN0cnVjdG9yKHQscyxlLGgpe3N1cGVyKHQscyxlLGgpLHRoaXMucGhhc2U9MX11cGRhdGUodCl7dGhpcy5waGFzZSs9dGhpcy5zYW1wbGVUaW1lKnQ7bGV0IHM9dGhpcy5waGFzZT49MT8xOjA7cmV0dXJuIHRoaXMucGhhc2U9dGhpcy5waGFzZSUxLHN9fWNsYXNzIFkgZXh0ZW5kcyBve2NvbnN0cnVjdG9yKHQscyxlLGgpe3N1cGVyKHQscyxlLGgpLHRoaXMucGhhc2U9MH11cGRhdGUodCxzKXtyZXR1cm4gdGhpcy5waGFzZSs9dGhpcy5zYW1wbGVUaW1lKnQsdGhpcy5waGFzZSUxPHM/MTotMX19Y2xhc3MgVyBleHRlbmRzIG97Y29uc3RydWN0b3IodCxzLGUsaCl7c3VwZXIodCxzLGUsaCksdGhpcy5waGFzZT0wfXVwZGF0ZSh0KXtyZXR1cm4gdGhpcy5waGFzZSs9dGhpcy5zYW1wbGVUaW1lKnQsdGhpcy5waGFzZSUxKjItMX19Y2xhc3MgWntjb25zdHJ1Y3Rvcigpe3RoaXMucGhhc2U9TWF0aC5yYW5kb20oKX11cGRhdGUodCl7Y29uc3Qgcz10L3NhbXBsZVJhdGU7bGV0IGU9Tyh0aGlzLnBoYXNlLHMpLGg9Mip0aGlzLnBoYXNlLTEtZTtyZXR1cm4gdGhpcy5waGFzZSs9cyx0aGlzLnBoYXNlPjEmJih0aGlzLnBoYXNlLT0xKSxofX1jbGFzcyBKIGV4dGVuZHMgb3tjb25zdHJ1Y3Rvcih0LHMsZSxoKXtzdXBlcih0LHMsZSxoKSx0aGlzLnBoYXNlPTAsdGhpcy5zeW5jU2duPSExfXVwZGF0ZSh0LHMsZSl7IXRoaXMuc3luY1NnbiYmcz4wJiYodGhpcy5waGFzZT0wKSx0aGlzLnN5bmNTZ249cz4wO2xldCBoPSh0aGlzLnBoYXNlK2UpJTE7cmV0dXJuIHRoaXMucGhhc2UrPXRoaXMuc2FtcGxlVGltZSp0LE1hdGguc2luKGgqMipNYXRoLlBJKX19Y2xhc3MgUXtkQlRvTGluZWFyKHQpe3JldHVybiBNYXRoLnBvdygxMCx0LzIwKX1saW5lYXJUb0RCKHQpe3JldHVybiAyMCpNYXRoLmxvZzEwKHQpfXVwZGF0ZSh0LHMsZSl7bGV0IGg9dGhpcy5saW5lYXJUb0RCKE1hdGguYWJzKHQpKSxhPTA7cmV0dXJuIGg+cyYmKGE9KGgtcykqKDEtMS9lKSksdGhpcy5kQlRvTGluZWFyKC1hKX19Y2xhc3MgdHQgZXh0ZW5kcyBve2NvbnN0cnVjdG9yKHQscyxlLGgpe3N1cGVyKHQscyxlLGgpLHRoaXMucGhhc2U9MH11cGRhdGUodCl7dGhpcy5waGFzZSs9dGhpcy5zYW1wbGVUaW1lKnQ7bGV0IHM9dGhpcy5waGFzZSUxO3JldHVybihzPC41PzIqczoxLTIqKHMtLjUpKSoyLTF9fWNsYXNzIHN0IGV4dGVuZHMgb3tjb25zdHJ1Y3Rvcih0LHMsZSxoKXtzdXBlcih0LHMsZSxoKTtjb25zdCBhPWUvMzA7ZyhDKGEpKSx0aGlzLmJ1ZmZlcj1uZXcgRmxvYXQzMkFycmF5KGEpLHRoaXMud3JpdGVQb3M9MH11cGRhdGUodCxzLGUsaCl7cmV0dXJuIHRoaXMuYnVmZmVyW3RoaXMud3JpdGVQb3NdPXQsdGhpcy53cml0ZVBvcysrLHRoaXMud3JpdGVQb3MldGhpcy5idWZmZXIubGVuZ3RoPT0wJiYodGhpcy53cml0ZVBvcz0wLHRoaXMuc2VuZCh7dHlwZToiU0VORF9TQU1QTEVTIixpZDpzLHNhbXBsZXM6dGhpcy5idWZmZXIsY2hhbm5lbHM6ZSxjaGFubmVsOmh9KSksdH19Y2xhc3MgZXR7Y29uc3RydWN0b3IoKXt0aGlzLmxhZ1VuaXQ9NDQxMCx0aGlzLnM9MH11cGRhdGUodCxzKXtyZXR1cm4gcz1zKnRoaXMubGFnVW5pdCxzPDEmJihzPTEpLHRoaXMucys9MS9zKih0LXRoaXMucyksdGhpcy5zfX1jbGFzcyBpdHtjb25zdHJ1Y3Rvcigpe3RoaXMubGFzdD0wfXVwZGF0ZSh0LHMsZSl7Y29uc3QgaD1zKk0sYT1lKk07bGV0IG49dC10aGlzLmxhc3Q7cmV0dXJuIG4+aD9uPWg6bjwtYSYmKG49LWEpLHRoaXMubGFzdCs9bix0aGlzLmxhc3R9fWNsYXNzIGh0IGV4dGVuZHMgb3tjb25zdHJ1Y3Rvcih0LHMsZSxoKXtzdXBlcih0LHMsZSxoKSx0aGlzLnM9MH11cGRhdGUodCxzKXtyZXR1cm4gcz1zKjFlMyxzPDEmJihzPTEpLHRoaXMucys9MS9zKih0LXRoaXMucyksdGhpcy5zfX1jbGFzcyBydCBleHRlbmRzIG97Y29uc3RydWN0b3IodCxzLGUsaCl7c3VwZXIodCxzLGUsaCksdGhpcy5maWx0ZXI9bmV3IHd9dXBkYXRlKHQscyxlKXtyZXR1cm4gdGhpcy5maWx0ZXIuYXBwbHkodCxzLGUpLHRoaXMuZmlsdGVyLnMxfX1jbGFzcyBhdCBleHRlbmRzIG97Y29uc3RydWN0b3IodCxzLGUsaCl7c3VwZXIodCxzLGUsaCksdGhpcy5maWx0ZXI9bmV3IHd9dXBkYXRlKHQscyxlKXtyZXR1cm4gdGhpcy5maWx0ZXIuYXBwbHkodCxzLGUpLHRoaXMuZmlsdGVyLnMwfX1jbGFzcyBudCBleHRlbmRzIG97Y29uc3RydWN0b3IodCxzLGUsaCl7c3VwZXIodCxzLGUsaCl9dXBkYXRlKHQscyl7cmV0dXJuIHM8MCYmKHM9MCkscz1zKzEsdD10KnMsNCooTWF0aC5hYnMoLjI1KnQrLjI1LU1hdGgucm91bmQoLjI1KnQrLjI1KSktLjI1KX19Y2xhc3MgdXQgZXh0ZW5kcyBve3VwZGF0ZSh0KXtyZXR1cm4gdH19Y2xhc3MgbSBleHRlbmRzIG97Y29uc3RydWN0b3IodCxzLGUsaCl7c3VwZXIodCxzLGUsaCksdGhpcy5ub3RlPTAsdGhpcy5mcmVxPTAsdGhpcy52ZWxvY2l0eT0wLHRoaXMuZ2F0ZVN0YXRlPSJvZmYiLHRoaXMudHlwZT0ibWlkaWluIix0aGlzLmNoYW5uZWw9LTF9aXNGcmVlKCl7cmV0dXJuIHRoaXMuZ2F0ZVN0YXRlPT09Im9mZiJ9bm90ZU9uKHQscyl7cz4wPyh0aGlzLm5vdGU9dCx0aGlzLnZlbG9jaXR5PXMsdGhpcy5mcmVxPTIqKigodC02OSkvMTIpKjQ0MCx0aGlzLmdhdGVTdGF0ZT0icHJldHJpZyIpOnRoaXMubm90ZU9mZigpfW5vdGVPZmYoKXt0aGlzLm5vdGU9MCx0aGlzLmdhdGVTdGF0ZT0ib2ZmIn1nZXRHYXRlKCl7c3dpdGNoKHRoaXMuZ2F0ZVN0YXRlKXtjYXNlInByZXRyaWciOnJldHVybiB0aGlzLmdhdGVTdGF0ZT0ib24iLDA7Y2FzZSJvbiI6cmV0dXJuIDE7Y2FzZSJvZmYiOnJldHVybiAwO2RlZmF1bHQ6ZyghMSl9fWdldEZyZXEoKXtzd2l0Y2godGhpcy5nYXRlU3RhdGUpe2Nhc2UicHJldHJpZyI6cmV0dXJuIHRoaXMuZ2F0ZVN0YXRlPSJvbiIsMDtjYXNlIm9uIjpyZXR1cm4gdGhpcy5mcmVxO2Nhc2Uib2ZmIjpyZXR1cm4gdGhpcy5mcmVxO2RlZmF1bHQ6ZyghMSl9fWdldFZlbG9jaXR5KCl7c3dpdGNoKHRoaXMuZ2F0ZVN0YXRlKXtjYXNlInByZXRyaWciOnJldHVybiB0aGlzLmdhdGVTdGF0ZT0ib24iLDA7Y2FzZSJvbiI6cmV0dXJuIHRoaXMudmVsb2NpdHk7Y2FzZSJvZmYiOnJldHVybiB0aGlzLnZlbG9jaXR5O2RlZmF1bHQ6ZyghMSl9fX1jbGFzcyBvdCBleHRlbmRzIG17Y29uc3RydWN0b3IodCxzLGUsaCl7c3VwZXIodCxzLGUsaCksdGhpcy50eXBlPSJtaWRpZ2F0ZSJ9dXBkYXRlKHQpe3JldHVybiB0aGlzLmNoYW5uZWw9dCx0aGlzLmdldEdhdGUoKX19Y2xhc3MgY3QgZXh0ZW5kcyBte2NvbnN0cnVjdG9yKHQscyxlLGgpe3N1cGVyKHQscyxlLGgpLHRoaXMudHlwZT0ibWlkaWZyZXEifXVwZGF0ZSh0KXtyZXR1cm4gdGhpcy5jaGFubmVsPXQsdGhpcy5nZXRGcmVxKCl9fWNsYXNzIGx0IGV4dGVuZHMgbXtjb25zdHJ1Y3Rvcih0LHMsZSxoKXtzdXBlcih0LHMsZSxoKSx0aGlzLnR5cGU9Im1pZGl2ZWwifXVwZGF0ZSh0KXtyZXR1cm4gdGhpcy5jaGFubmVsPXQsdGhpcy5nZXRWZWxvY2l0eSgpfX1jbGFzcyBkdHtjb25zdHJ1Y3Rvcih0LHMsZSxoKXt0aGlzLnVwPSExLHRoaXMuc2VuZD1oLHRoaXMudmFsdWU9MCx0aGlzLnR5cGU9ImNjIn1zZXRWYWx1ZSh0KXt0aGlzLnZhbHVlPXR9dXBkYXRlKHQscyxlKXtyZXR1cm4gdGhpcy5pZD1zLCF0aGlzLnVwJiZ0PjA/KHRoaXMudXA9ITAsdGhpcy5zZW5kKHt0eXBlOiJTSUdOQUxfVFJJR0dFUiIsaWQ6cyx0aW1lOmV9KSx0aGlzLnZhbHVlKToodGhpcy51cD10PjAsdGhpcy52YWx1ZSl9fWNsYXNzIHB0IGV4dGVuZHMgb3tjb25zdHJ1Y3Rvcih0LHMsZSxoKXtzdXBlcih0LHMsZSxoKSx0aGlzLnR5cGU9ImNjIix0aGlzLnZhbHVlPXMuaW5wdXRzWzFdPz8wfXNldFZhbHVlKHQpe3RoaXMudmFsdWU9dH11cGRhdGUodCl7cmV0dXJuIHRoaXMuaWQ9dCx0aGlzLnZhbHVlfX1jbGFzcyBmdCBleHRlbmRzIG97Y29uc3RydWN0b3IodCxzLGUsaCl7c3VwZXIodCxzLGUsaCksdGhpcy50eXBlPSJtaWRpY2MiLHRoaXMudmFsdWU9cy5pbnB1dHNbMl0/Py0xLHRoaXMuY2hhbm5lbD0tMSx0aGlzLmNjbnVtYmVyPS0xfXNldFZhbHVlKHQpe3RoaXMudmFsdWU9dH11cGRhdGUodCxzKXtyZXR1cm4gdGhpcy5jY251bWJlcj10LHRoaXMuY2hhbm5lbD1zLHRoaXMudmFsdWV9fWNsYXNzIGJ0IGV4dGVuZHMgb3tjb25zdHJ1Y3Rvcih0LHMsZSxoKXtzdXBlcih0LHMsZSxoKSx0aGlzLmNsb2NrU2duPSEwLHRoaXMuc3RlcD0wLHRoaXMuZmlyc3Q9ITB9dXBkYXRlKHQsLi4ucyl7cmV0dXJuIXRoaXMuY2xvY2tTZ24mJnQ+MD8odGhpcy5zdGVwPSh0aGlzLnN0ZXArMSklcy5sZW5ndGgsdGhpcy5jbG9ja1Nnbj10PjAsMCk6KHRoaXMuY2xvY2tTZ249dD4wLHNbdGhpcy5zdGVwXSl9fWNsYXNzIGd0IGV4dGVuZHMgb3t1cGRhdGUodCwuLi5zKXtjb25zdCBlPXQlcy5sZW5ndGgrcy5sZW5ndGg7cmV0dXJuIHNbTWF0aC5mbG9vcihlKSVzLmxlbmd0aF19fWNsYXNzIG10e3VwZGF0ZSh0LHMsZSxoLGEpe2xldCBuPUUodCxzLGUpO3JldHVybiBBKG4saCxhKX19Y2xhc3MgU3R7dXBkYXRlKHQscyxlKXtyZXR1cm4gTWF0aC5taW4oTWF0aC5tYXgodCxzKSxlKX19Y2xhc3Mgd3R7Y29uc3RydWN0b3IoKXt0aGlzLmhpPSExfXVwZGF0ZSh0KXtyZXR1cm4hdGhpcy5oaSYmdD4wPyh0aGlzLmhpPSEwLDEpOih0aGlzLmhpJiZ0PD0wJiYodGhpcy5oaT0hMSksMCl9fWNsYXNzIE10e2NvbnN0cnVjdG9yKCl7dGhpcy54MT0wLHRoaXMueDI9MCx0aGlzLnkxPTAsdGhpcy55Mj0wLHRoaXMuYTA9MSx0aGlzLmExPTAsdGhpcy5hMj0wLHRoaXMuYjA9MSx0aGlzLmIxPTAsdGhpcy5iMj0wfXVwZGF0ZSh0PTAscz0wLGU9NTAwLGg9MSxhPTEpe2NvbnN0IG49MipNYXRoLlBJKmUvc2FtcGxlUmF0ZSxsPU1hdGguc2luKG4pO2g9TWF0aC5wb3coMTAsaC8yMCk7Y29uc3QgYz1sLygyKmgpLHU9TWF0aC5jb3Mobik7aWYocz09PTApdGhpcy5iMT0xLXUsdGhpcy5iMD10aGlzLmIxLzIsdGhpcy5iMj10aGlzLmIwLHRoaXMuYTA9MStjLHRoaXMuYTE9LTIqdSx0aGlzLmEyPTEtYztlbHNlIGlmKHM9PT0xKXRoaXMuYjA9KDErdSkvMix0aGlzLmIxPS0oMSt1KSx0aGlzLmIyPXRoaXMuYjAsdGhpcy5hMD0xK2MsdGhpcy5hMT0tMip1LHRoaXMuYTI9MS1jO2Vsc2UgaWYocz09PTIpdGhpcy5iMD1sLzIsdGhpcy5iMT0wLHRoaXMuYjI9LXRoaXMuYjAsdGhpcy5hMD0xK2MsdGhpcy5hMT0tMip1LHRoaXMuYTI9MS1jO2Vsc2UgaWYocz09PTMpdGhpcy5iMD0xLHRoaXMuYjE9LTIqdSx0aGlzLmIyPTEsdGhpcy5hMD0xK2MsdGhpcy5hMT0tMip1LHRoaXMuYTI9MS1jO2Vsc2UgaWYocz09PTQpdGhpcy5iMD0xLWMsdGhpcy5iMT0tMip1LHRoaXMuYjI9MStjLHRoaXMuYTA9MStjLHRoaXMuYTE9LTIqdSx0aGlzLmEyPTEtYztlbHNlIGlmKHM9PT01KXtjb25zdCByPU1hdGgucG93KDEwLGEvNDApO3RoaXMuYjA9MStjKnIsdGhpcy5iMT0tMip1LHRoaXMuYjI9MS1jKnIsdGhpcy5hMD0xK2Mvcix0aGlzLmExPS0yKnUsdGhpcy5hMj0xLWMvcn1lbHNlIGlmKHM9PT02KXtjb25zdCByPU1hdGgucG93KDEwLGEvNDApLGQ9MipNYXRoLnNxcnQocikqYyxwPShyLTEpKnUsZj0ocisxKSp1O3RoaXMuYjA9cioocisxLXArZCksdGhpcy5iMT0yKnIqKHItMS1mKSx0aGlzLmIyPXIqKHIrMS1wLWQpLHRoaXMuYTA9cisxK3ArZCx0aGlzLmExPS0yKihyLTErZiksdGhpcy5hMj1yKzErcC1kfWVsc2UgaWYocz09PTcpe2NvbnN0IHI9TWF0aC5wb3coMTAsYS80MCksZD0yKk1hdGguc3FydChyKSpjLHA9KHItMSkqdSxmPShyKzEpKnU7dGhpcy5iMD1yKihyKzErcCtkKSx0aGlzLmIxPS0yKnIqKHItMStmKSx0aGlzLmIyPXIqKHIrMStwLWQpLHRoaXMuYTA9cisxLXArZCx0aGlzLmExPTIqKHItMS1mKSx0aGlzLmEyPXIrMS1wLWR9dGhpcy5iMC89dGhpcy5hMCx0aGlzLmIxLz10aGlzLmEwLHRoaXMuYjIvPXRoaXMuYTAsdGhpcy5hMS89dGhpcy5hMCx0aGlzLmEyLz10aGlzLmEwLHRoaXMuYTA9MTtjb25zdCBiPXRoaXMuYjAqdCt0aGlzLmIxKnRoaXMueDErdGhpcy5iMip0aGlzLngyLXRoaXMuYTEqdGhpcy55MS10aGlzLmEyKnRoaXMueTI7cmV0dXJuIHRoaXMueDI9dGhpcy54MSx0aGlzLngxPXQsdGhpcy55Mj10aGlzLnkxLHRoaXMueTE9YixifX1jb25zdCB2dD1PYmplY3QuZnJlZXplKE9iamVjdC5kZWZpbmVQcm9wZXJ0eSh7X19wcm90b19fOm51bGwsQURTUk5vZGU6RCxBdWRpb0luOnV0LEF1ZGlvTm9kZTpvLEJQRjphdCxCaXF1YWRGaWx0ZXI6TXQsQnJvd25Ob2lzZU9zYzp6LENDOnB0LENMT0NLX1BQUTp2LENMT0NLX1BQUzpOLENsaXA6U3QsQ2xvY2s6VixDbG9ja0RpdjpxLENsb2NrT3V0OkwsRGVsYXk6RixEaXN0b3J0OlIsRHVzdE9zYzokLEZpbHRlcjpydCxGb2xkOm50LEhvbGQ6QixJbXB1bHNlT3NjOlgsTGFnOmV0LExjZ05vaXNlOmosTWlkaUNDOmZ0LE1pZGlGcmVxOmN0LE1pZGlHYXRlOm90LE1pZGlJbjptLE1pZGlWZWw6bHQsTm9pc2VPc2M6SyxPdXRwdXQ6RyxQaWNrOmd0LFBpbmtOb2lzZTpILFB1bHNlT3NjOlksUmVtYXA6bXQsU2F3T3NjOlosU2NvcGU6c3QsU2VxdWVuY2U6YnQsU2lkZWNoYWluQ29tcHJlc3NvcjpRLFNpZ25hbDpkdCxTaW5lT3NjOkosU2xldzppdCxTbGlkZTpodCxUcmlPc2M6dHQsVHJpZzp3dCxaYXdPc2M6V30sU3ltYm9sLnRvU3RyaW5nVGFnLHt2YWx1ZToiTW9kdWxlIn0pKSx4dD0xMjgseXQ9bmV3IE1hcChPYmplY3QuZW50cmllcyh2dCkpO2NsYXNzIEl0IGV4dGVuZHMgQXVkaW9Xb3JrbGV0UHJvY2Vzc29ye2NvbnN0cnVjdG9yKCl7c3VwZXIoKSx0aGlzLnBsYXlQb3M9MDtjb25zdCB0PTE2O3RoaXMub3V0cHV0cz1uZXcgQXJyYXkodCkuZmlsbCgwKSx0aGlzLnNvdXJjZXM9bmV3IEFycmF5KHQpLmZpbGwoMCksdGhpcy5nYXRlRW5kZWQ9ITEsdGhpcy5zdGFydGVkPSExLHRoaXMucG9ydC5vbm1lc3NhZ2U9cz0+e3ZhciB1LGI7bGV0e3NyYzplLHNjaGVtYTp7dWdlbnM6aCxyZWdpc3RlcnM6YX0sc3RhcnQ6bixnYXRlRW5kOmwsZW5kOmN9PXMuZGF0YTt0aGlzLnN0YXJ0PW4sdGhpcy5nYXRlRW5kPWwsdGhpcy5lbmQ9Yyx0aGlzLnJlZ2lzdGVycz1uZXcgQXJyYXkoYSkuZmlsbCgwKSx0aGlzLnNyYz1gby5maWxsKDApOyAvLyByZXNldCBvdXRwdXRzCiR7ZX1gLHRoaXMubm9kZXM9W107Zm9yKGxldCByPTA7cjxoLmxlbmd0aDtyKyspe2NvbnN0IGQ9aFtyXSxwPXl0LmdldChkLnR5cGUpLGY9bmV3IHAocixkLHNhbXBsZVJhdGUpO2YudHlwZT09PSJjYyImJigoYj0odT1kLmlucHV0cyk9PW51bGw/dm9pZCAwOnVbMF0pIT1udWxsJiZiLmluY2x1ZGVzKCJzdHJ1ZGVsLWdhdGUiKSkmJihmLnNldFZhbHVlKDEpLHRoaXMuZ2F0ZU5vZGU9ZiksdGhpcy5ub2Rlc1tyXT1mfXRoaXMuZ2VuU2FtcGxlPW5ldyBGdW5jdGlvbigidGltZSIsIm5vZGVzIiwiaW5wdXQiLCJyIiwibyIsInMiLHRoaXMuc3JjKX19cHJvY2Vzcyh0LHMpe3ZhciBsLGM7Y29uc3QgZT0obD10WzBdKT09bnVsbD92b2lkIDA6bFswXTtpZihjdXJyZW50VGltZT49dGhpcy5lbmQpcmV0dXJuITE7aWYodGhpcy5nZW5TYW1wbGU9PT12b2lkIDB8fGN1cnJlbnRUaW1lPHRoaXMuc3RhcnQpcmV0dXJuITA7dGhpcy5zdGFydGVkPSEwLCF0aGlzLmdhdGVFbmRlZCYmY3VycmVudFRpbWU+dGhpcy5nYXRlRW5kJiYoKGM9dGhpcy5nYXRlTm9kZSk9PW51bGx8fGMuc2V0VmFsdWUoMCksdGhpcy5nYXRlRW5kZWQ9ITApO2NvbnN0IGg9c1swXSxhPWhbMF0sbj1oWzFdO2ZvcihsZXQgdT0wO3U8eHQ7dSsrKXt0aGlzLmdlblNhbXBsZSh0aGlzLnBsYXlQb3MsdGhpcy5ub2RlcyxlP2VbdV06MCx0aGlzLnJlZ2lzdGVycyx0aGlzLm91dHB1dHMsdGhpcy5zb3VyY2VzKTtjb25zdCBiPXRoaXMub3V0cHV0c1swXSxyPXRoaXMub3V0cHV0c1sxXTtuPyhhW3VdPWIsblt1XT1yKTphW3VdPS41KihiK3IpLHRoaXMucGxheVBvcys9MS9zYW1wbGVSYXRlfXJldHVybiEwfX1yZWdpc3RlclByb2Nlc3NvcigiZ2VuZXJpYy1wcm9jZXNzb3IiLEl0KX0pKCk7Cg==";

class o {
  constructor(e, n) {
    this.type = e, n !== undefined && (this.value = n), this.ins = [];
  }
  static parseInput(e, n) {
    if (typeof e == "function") {
      if (!n)
        throw new Error(
          "tried to parse function input without without passing node.."
        );
      return e(n);
    }
    return typeof e == "object" ? e : typeof e == "number" && !isNaN(e) || typeof e == "string" ? g(e) : (console.log(
      `invalid input type "${typeof e}" for node of type "${n.type}", falling back to 0. The input was:`,
      e
    ), 0);
  }
}
const d = (t, e) => new o(t, e);
let p = /* @__PURE__ */ new Map();
const h = "poly", N = "exit";
o.prototype.inherit = function(t) {
  return t.inputOf && (this.inputOf = t.inputOf), t.outputOf && (this.outputOf = t.outputOf), this;
};
o.prototype.toObject = function() {
  return JSON.parse(JSON.stringify(this));
};
o.prototype.stringify = function() {
  return JSON.stringify(this, null, 2).replaceAll('"', "'");
};
function j(t, ...e) {
  let n = 1;
  if (e = e.map((i) => {
    if (Array.isArray(i)) {
      if (i.length === 1)
        return i[0];
      i = new o(h).withIns(...i);
    }
    if (typeof i == "function") {
      const r = i(new o("peek"));
      r.type === h && (n = Math.max(r.ins.length, n));
    }
    return i.type === h && (n = Math.max(i.ins.length, n)), i;
  }), n === 1) {
    const i = d(t);
    return i.withIns(...e.map((r) => o.parseInput(r, i)));
  }
  if (t === N) {
    const i = e.map((r) => r.type === h ? r.ins.map((l) => o.parseInput(l).inherit(l)) : r).flat();
    return d(N).withIns(...i);
  }
  const s = Array.from({ length: n }, (i, r) => {
    const l = new o(t), y = e.map((a) => a.type === h ? o.parseInput(a.ins[r % a.ins.length], l).inherit(a) : (a = o.parseInput(a, l), a.type === h && (a = a.ins[r]), a));
    return l.withIns(...y);
  });
  return new o(h).withIns(...s);
}
function C(t, e) {
  const n = p.get(t);
  return n?.ins?.[e] ? n.ins[e].name : "";
}
let M = (t, e) => w(t, (...n) => j(t, ...n), e);
p.set("register", {
  tags: ["meta"],
  graph: false,
  description: "Registers a new Node function. Sets it on the prototype + returns the function itself. Like `module` but doesn't hide complexity in graph viz.",
  examples: [
    `let kick = register('kick', gate => gate.adsr(0,.11,0,.11)
.apply(env => env.mul(env)
  .mul(158)
  .sine(env)
  .distort(.85)
))
impulse(2).kick().out()`
  ]
});
let w = (t, e, n) => (n && p.set(t, n), o.prototype[t] = function(...s) {
  return e(this, ...s);
}, o.prototype["_" + t] = function() {
  return this;
}, e);
p.set("module", {
  tags: ["meta"],
  graph: true,
  description: "Creates a module. Like `register`, but the graph viz will hide the internal complexity of the module.",
  examples: [
    `let kick = module('kick', gate => gate.adsr(0,.11,0,.11)
.apply(env => env.mul(env)
  .mul(158)
  .sine(env)
  .distort(.85)
))
impulse(2).kick().out()`
  ]
});
let T = 0;
function L(t, e, n) {
  return w(
    t,
    (...s) => {
      const i = T++;
      return s = s.map(
        (r, l) => o.parseInput(r).asModuleInput?.(t, i, l)
      ), e(...s).asModuleOutput?.(t, i);
    },
    n
  );
}
p.set("n", {
  tags: ["math"],
  description: "Constant value node. Turns a number into a Node.",
  ins: [{ name: "value", default: 0 }]
});
function g(t) {
  return Array.isArray(t) ? poly(...t.map((e) => g(e))) : typeof t == "object" ? t : d("n", t);
}
p.set("out", {
  tags: ["meta"],
  description: "Sends the node to the audio output"
});
p.set("withIns", {
  internal: true,
  tags: ["innards"],
  description: "Sets the inputs of a node. Returns the node itself",
  ins: [{ name: "in", dynamic: true }]
});
o.prototype.withIns = function(...t) {
  return this.ins = t, this;
};
p.set("flatten", {
  internal: true,
  tags: ["innards"],
  description: "Flattens the node to a list of all nodes in the graph, where each Node's ins are now indices"
});
o.prototype.flatten = function() {
  return F(this);
};
p.set("apply", {
  graph: true,
  tags: ["meta"],
  description: "Applies the given function to the Node. Useful when a node has to be used multiple times.",
  examples: [
    `impulse(4)
.apply(imp=>imp
  .seq(110,220,330,440)
  .sine()
  .mul( imp.ad(.1,.1) )
).out()`
  ]
});
o.prototype.apply = function(t) {
  return t(this);
};
p.set("clone", {
  internal: true,
  tags: ["innards"],
  description: "Clones the node"
});
o.prototype.clone = function() {
  return new o(this.type, this.value).withIns(...this.ins);
};
p.set("map", {
  tags: ["meta"],
  description: "Applies the given function to all ins if it's poly node. Otherwise it applies the function to itself.",
  examples: [
    `n([110,220,330])
.map( freq=>freq.mul([1,1.007]).saw().mix() )
.mix(2).mul(.5).out()`
  ]
});
o.prototype.map = function(t) {
  return this.type !== "poly" ? t(this) : poly(...this.ins.map(t));
};
o.prototype.channel = function(t) {
  return this.type !== "poly" ? this : this.ins[t % this.ins.length];
};
p.set("select", {
  tags: ["meta"],
  graph: true,
  description: "Find the first occurence of the given type up in the graph and returns the match. Useful to exit a feedback loop at another point.",
  examples: [
    `sine(220).mul(impulse(1).ad(.001,.2))
.add( x=>x.delay(.2).mul(.8) )
.select('delay').out()
`
  ]
});
o.prototype.select = function(t) {
  for (let e of this.ins) {
    if (e.type === t)
      return e;
    const n = e.select(t);
    if (n)
      return n;
  }
};
p.set("debug", {
  tags: ["meta"],
  description: "Logs the node to the console"
});
o.prototype.debug = function(t = (e) => e) {
  return console.log(t(this)), this;
};
function U(t) {
  const e = modules.get(t), n = Array.from(
    { length: e.length },
    (i, r) => d(`$INPUT${r}`)
  ), s = e(...n);
  return JSON.stringify(s, null, 2);
}
function F(t) {
  const e = [];
  return x(t, (n) => (e.push(n), n)), e.map((n) => {
    let s = {
      ...n,
      type: n.type,
      ins: n.ins.map((i) => e.indexOf(i) + "")
    };
    return n.value !== undefined && (s.value = n.value), n.to !== undefined && (s.to = e.indexOf(n.to)), s;
  });
}
let J = M("exit", { internal: true });
function _$1(t, e) {
  let n = [];
  const s = w("out", function(r, l = [0, 1]) {
    return n.push(r.output(l)), r;
  });
  return e ? (e.out = s, Function(...Object.keys(e), t)(...Object.values(e))) : (globalThis.out = s, Function(t)()), J(...n);
}
o.prototype.over = function(t) {
  return this.apply((e) => add(e, t(e)));
};
o.prototype.dfs = function(t, e) {
  return this.apply((n) => x(n, t, e));
};
o.prototype.apply2 = function(t) {
  return t(this, this);
};
let x = (t, e, n = []) => (t = e(t, n), n.push(t), t.ins = t.ins.map((s) => n.includes(s) ? s : x(s, e, n)), t);
o.prototype.asModuleInput = function(t, e, n) {
  return this.inputOf = this.inputOf || [], this.inputOf.push([t, e, n]), this;
};
o.prototype.asModuleOutput = function(t, e) {
  return this.outputOf = [t, e], this;
};
function R(t, e = {}) {
  const {
    log: n = false,
    lang: s = "js",
    fallbackType: i = "thru",
    constType: r = "n",
    getRegister: l = (u) => `r[${u}]`,
    getOutput: y = (u) => `o[${u}]`,
    getSource: a = (u) => `s[${u}]`
  } = e;
  n && console.log("compile", t);
  const c = q(t);
  let O = [], v = (u) => c[u].type !== r ? l(u) : typeof c[u].value == "string" ? `"${c[u].value}"` : c[u].value;
  const m = [];
  for (let u in c) {
    const I = c[u], b = c[u].ins.map((A) => v(c.indexOf(A))), S = m.length;
    let f = p.get(I.type);
    f || (console.warn(
      `unhandled node type "${c[u].type}". falling back to "${i}"`
    ), f = p.get(i));
    const $ = {
      vars: b,
      node: I,
      nodes: c,
      id: u,
      ugenIndex: S,
      ugen: f.ugen,
      name: v(u),
      lang: s,
      getRegister: l,
      getOutput: y,
      getSource: a
    };
    f.compile && O.push(f.compile($)), f.ugen && m.push({ type: f.ugen, inputs: b });
  }
  const k = O.join(`
`);
  return n && (console.log("compiled code:"), console.log(k)), { src: k, ugens: m, registers: c.length };
}
o.prototype.compile = function(t) {
  return R(this, t);
};
function q(t) {
  const e = [], n = /* @__PURE__ */ new Set();
  function s(i) {
    if (!(typeof i != "object" || n.has(i))) {
      n.add(i);
      for (let r in i.ins)
        s(i.ins[r]);
      e.push(i);
    }
  }
  return s(t), e;
}

const graph = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  Node: o,
  compile: R,
  evaluate: _$1,
  exit: J,
  exportModule: U,
  getInletName: C,
  getNode: j,
  module: L,
  n: g,
  node: d,
  nodeRegistry: p,
  outputType: N,
  polyType: h,
  register: w,
  registerNode: M
}, Symbol.toStringTag, { value: 'Module' }));

let defSin$1 = (input) => `Math.sin(${input})`;
let defCos$1 = (input) => `Math.cos(${input})`;
let defTan$1 = (input) => `Math.tan(${input})`;
let defAsin$1 = (input) => `Math.asin(${input})`;
let defAcos$1 = (input) => `Math.acos(${input})`;
let defAtan$1 = (input) => `Math.atan(${input})`;
let def$1 = (name, value, comment) =>
  `${name} = ${value};${comment ? ` /* ${comment} */` : ""}`;

let defUgen$1 = (meta, ...args) => {
  return def$1(
    meta.name,
    `nodes[${meta.ugenIndex}].update(${args.join(",")})`,
    meta.node.type
  );
};

let midinote$2 = (note) => `(2 ** ((${note} - 69) / 12) * 440)`;
let pow$2 = (a, b) => `${a} ** ${b}`;
let exp$2 = (input) => `Math.exp(${input})`;
let log$2 = (input) => `Math.log(${input})`;
let mod$2 = (a, b) => `${a}%${b}`;
let abs$2 = (input) => `Math.abs(${input})`;
let round$2 = (input) => `Math.round(${input})`;
let floor$2 = (input) => `Math.floor(${input})`;
let sign$1 = (input) => `Math.sign(${input})`;
let ceil$2 = (input) => `Math.ceil(${input})`;
let min$2 = (a, b) => `Math.min(${a}, ${b})`;
let max$2 = (a, b) => `Math.max(${a}, ${b})`;
let pair_make$1 = (a, b) => `[${a}, ${b}]`;
let pair_a$1 = (p) => `${p}[0]`;
let pair_b$1 = (p) => `${p}[1]`;
let pair_a_min$1 = (p, q) => `(${pair_a$1(p)} < ${pair_a$1(q)} ? ${p} : ${q})`;
let pair_a_max$1 = (p, q) => `(${pair_a$1(p)} > ${pair_a$1(q)} ? ${p} : ${q})`;

const js = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  abs: abs$2,
  ceil: ceil$2,
  def: def$1,
  defAcos: defAcos$1,
  defAsin: defAsin$1,
  defAtan: defAtan$1,
  defCos: defCos$1,
  defSin: defSin$1,
  defTan: defTan$1,
  defUgen: defUgen$1,
  exp: exp$2,
  floor: floor$2,
  log: log$2,
  max: max$2,
  midinote: midinote$2,
  min: min$2,
  mod: mod$2,
  pair_a: pair_a$1,
  pair_a_max: pair_a_max$1,
  pair_a_min: pair_a_min$1,
  pair_b: pair_b$1,
  pair_make: pair_make$1,
  pow: pow$2,
  round: round$2,
  sign: sign$1
}, Symbol.toStringTag, { value: 'Module' }));

let defSin = (input) => `sin(${input})`;
let defCos = (input) => `cos(${input})`;
let defTan = (input) => `tan(${input})`;
let defAsin = (input) => `asin(${input})`;
let defAcos = (input) => `acos(${input})`;
let defAtan = (input) => `atan(${input})`;
let def = (name, value, comment) =>
  `${name} = ${value};${comment ? ` /* ${comment} */` : ""}`;

let defUgen = (meta, ...args) => {
  args.unshift(`nodes[${meta.ugenIndex}]`);
  if (meta.ugen === "Sequence" || meta.ugen === "Pick") {
    const len = args.length - 2;
    const seq = `(float[${len}]){${args.slice(2).join(",")}}`;
    return def(
      meta.name,
      `${meta.ugen}_update(${args[0]}, ${args[1]}, ${len}, ${seq})`,
      meta.ugen
    );
  }
  return def(meta.name, `${meta.ugen}_update(${args.join(",")})`, meta.ugen);
};

let midinote$1 = (note) => `pow(2.0, ((${note} - 69.0) / 12.0)) * 440.0`;
let pow$1 = (a, b) => `pow(${a}, ${b})`;
let exp$1 = (a) => `exp(${a})`;
let log$1 = (input) => `log(${input})`;
let mod$1 = (a, b) => `${a}>=${b}?${a}-${b}:${a}`;
let abs$1 = (input) => `fabs(${input})`;
let min$1 = (a, b) => `fmin(${a}, ${b})`;
let max$1 = (a, b) => `fmax(${a}, ${b})`;
let round$1 = (a) => `fround(${a})`;
let floor$1 = (a) => `floor(${a})`;
let ceil$1 = (a) => `ceil(${a})`;
let pair_make = (value, i) => `((pair) {${value}, ${i}})`;
let pair_a = (p) => `${p}.a`;
let pair_b = (p) => `${p}.b`;
let pair_a_min = (p, q) => `(${pair_a(p)} < ${pair_a(q)} ? ${p} : ${q})`;
let pair_a_max = (p, q) => `(${pair_a(p)} > ${pair_a(q)} ? ${p} : ${q})`;

const c = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  abs: abs$1,
  ceil: ceil$1,
  def,
  defAcos,
  defAsin,
  defAtan,
  defCos,
  defSin,
  defTan,
  defUgen,
  exp: exp$1,
  floor: floor$1,
  log: log$1,
  max: max$1,
  midinote: midinote$1,
  min: min$1,
  mod: mod$1,
  pair_a,
  pair_a_max,
  pair_a_min,
  pair_b,
  pair_make,
  pow: pow$1,
  round: round$1
}, Symbol.toStringTag, { value: 'Module' }));

const langs = {
  js,
  c,
};

const registerUgen = (type, className) =>
  M(type, {
    ugen: className,
    compile: ({ vars, ...meta }) => langs[meta.lang].defUgen(meta, ...vars),
  });

let time = w("time", (code) => new o("time", code), {
  tags: ["meta"],
  description: "Returns elapsed time in seconds",
  compile: ({ name, lang }) => langs[lang].def(name, "time"),
});

let raw = w(
  "raw",
  (input, code) => new o("raw", code).withIns(g(input)),
  {
    ins: [
      { name: "in" },
      {
        name: "code",
        description:
          "expression with variable `t` being the elapsed time and `$input` the input.",
      },
    ],
    tags: ["meta"],
    description: "Raw code node, expects floats between -1 and 1",
    compile: ({ vars, node, name }) => `let $input = ${vars[0]}; 
const ${name} = (${node.value}); // raw`,
    examples: [
      `sine(4).range(.5,1)
.raw("(time*110%1*2-1)*$input")
.out()`,
    ],
  }
);

let bytebeat = w(
  "bytebeat",
  (t, code) => new o("bytebeat", code).withIns(g(t)),
  {
    ins: [
      { name: "t", description: "time in samples" },
      {
        name: "code",
        description: "bytebeat code with variable `t`",
      },
    ],
    tags: ["meta"],
    description: "Bytebeat node, expects numbers from 0 to 255",
    examples: [
      `time().mul(8000).bytebeat\`
// Fractalized Past
// by: lhphr
// from: https://dollchan.net/btb/res/3.html#69

(t>>10^t>>11)%5*((t>>14&3^t>>15&1)+1)*t%99+((3+(t>>14&3)-(t>>16&1))/3*t%99&64)
\`.out()`,
    ],
    compile: ({ vars, node, name }) => `let t = ${vars[0]}; 
const ${name} = ((${node.value}) & 255) / 127.5 - 1; // bytebeat`,
  }
);

let floatbeat = w(
  "floatbeat",
  (t, code) => new o("bytebeat", code).withIns(g(t)),
  {
    ins: [
      { name: "t", description: "time in samples" },
      {
        name: "code",
        description: "floatbeat code with variable `t`",
      },
    ],
    tags: ["meta"],
    description: "Raw code node, expects numbers from -1 to 1",
    compile: ({ vars, node, name }) => {
      return `let t = ${vars[0]}; const ${name} = (${node.value}); // floatbeat`;
    },
  }
);

let adsr = M("adsr", {
  ugen: "ADSRNode",
  tags: ["envelope"],
  description: "ADSR envelope",
  examples: [
    `impulse(1).perc(.5)
.adsr(.01, .1, .5, .1)
.mul(sine(220)).out()`,
  ],
  ins: [
    { name: "gate", default: 0, description: "gate input" },
    { name: "att", default: 0.02, description: "attack time" },
    { name: "dec", default: 0.1, description: "decay time" },
    { name: "sus", default: 0.2, description: "sustain level" },
    { name: "rel", default: 0.1, description: "release time" },
  ],
  compile: ({
    vars: [gate = 0, att = 0.02, dec = 0.1, sus = 0.2, rel = 0.1],
    ...meta
  }) => langs[meta.lang].defUgen(meta, "time", gate, att, dec, sus, rel),
});
let ar = L(
  "ar",
  (gate = 0, attack = 0.02, release = 0.1) => gate.adsr(attack, 0, 1, release),
  {
    tags: ["envelope"],
    description: "AR envelope",
    examples: [`impulse(1).ad(.01, .1).mul(sine(220)).out()`],
    ins: [
      { name: "trig", default: 0, description: "gate input" },
      { name: "att", default: 0.02, description: "attack time" },
      { name: "rel", default: 0.1, description: "release time" },
    ],
  }
);
let ad = L(
  "ad",
  (gate = 0, attack = 0.02, decay = 0.1) => gate.adsr(attack, decay, 0, decay),
  {
    tags: ["envelope"],
    description: "AD envelope",
    examples: [`impulse(1).ad(.01, .1).mul(sine(220)).out()`],
    ins: [
      { name: "trig", default: 0, description: "gate input" },
      { name: "att", default: 0.02, description: "attack time" },
      { name: "dec", default: 0.1, description: "decay time" },
    ],
  }
);

let clock = M("clock", {
  ugen: "Clock",
  internal: true, // impulse is the preferred way..
  tags: ["regular", "clock"],
  description: "Clock source, with tempo in BPM",
  examples: [`clock(120).clockdiv(16).mul(sine(220)).out()`],
  ins: [
    {
      name: "bpm",
      default: 120,
      description: "clock tempo in bpm (beats per minute)",
    },
  ],
  compile: ({ vars: [bpm = 120], ...meta }) =>
    langs[meta.lang].defUgen(meta, bpm),
});
let clockdiv = M("clockdiv", {
  ugen: "ClockDiv",
  tags: ["clock", "trigger"],
  description: "Clock signal divider",
  examples: [`impulse(8).clockdiv(2).ad(.1,.1).mul(sine(220)).out()`],
  ins: [
    { name: "clock", default: 0, description: "clock input" },
    { name: "divisor", default: 2, description: "tempo divisor" },
  ],
  compile: ({ vars: [clock = 0, divisor = 2], ...meta }) =>
    langs[meta.lang].defUgen(meta, clock, divisor),
});

let distort = M("distort", {
  ugen: "Distort",
  tags: ["fx", "distortion"],
  description: "Overdrive-style distortion",
  examples: [
    `sine(220)
.distort( saw(.5).range(0,1) )
.out()`,
  ],
  ins: [
    { name: "in", default: 0 },
    { name: "amt", default: 0, description: "distortion amount" },
  ],
  compile: ({ vars: [input = 0, amt = 0], ...meta }) =>
    langs[meta.lang].defUgen(meta, input, amt),
});

let noise = M("noise", {
  ugen: "NoiseOsc",
  tags: ["source", "noise"],
  description: "White noise source",
  examples: ["noise().mul(.25).out()"],
  ins: [
    {
      name: "next",
      default: 1,
      description:
        "if 0, the noise will hold the previous value. defaults to 1.",
    },
  ],
  compile: ({ lang, vars: [next = 1], ...meta }) =>
    langs[lang].defUgen(meta, next),
});

let rng = M("lcgnoise", {
  ugen: "LcgNoise",
  tags: ["source", "noise"],
  description: "Lcg white noise source.",
  examples: ["lcgnoise().mul(.25).out()"],
  ins: [
    {
      name: "next",
      default: 1,
      description:
        "if 0, the noise will hold the previous value. defaults to 1.",
    },
    {
      name: "reset",
      default: 0,
      description: "if 1, the random number generator sequence will reset.",
    },
  ],
  compile: ({ lang, vars: [next = 1, reset = 0], ...meta }) =>
    langs[lang].defUgen(meta, next, reset),
});

// todo: how to show "pink" in reference?
let pink = M("pink", {
  ugen: "PinkNoise",
  tags: ["source", "noise"],
  description: "Pink noise source",
  examples: ["pink().mul(.5).out()"],
  ins: [],
  compile: ({ lang, ...meta }) => langs[lang].defUgen(meta),
});

let brown = M("brown", {
  ugen: "BrownNoiseOsc",
  tags: ["source", "noise"],
  description: "Brown noise source",
  examples: ["brown().out()"],
  ins: [],
  compile: ({ lang, ...meta }) => langs[lang].defUgen(meta),
});

let dust = M("dust", {
  ugen: "DustOsc",
  tags: ["trigger", "noise", "source"],
  description: "Generates random impulses from 0 to +1.",
  examples: ["dust(200).out()"],
  ins: [
    { name: "density", default: 0, description: "average impulses per second" },
  ],
  compile: ({ vars: [density = 0], ...meta }) =>
    langs[meta.lang].defUgen(meta, density),
});

let impulse = M("impulse", {
  ugen: "ImpulseOsc",
  tags: ["regular", "trigger"],
  description: "Regular single sample impulses (0 - 1)",
  examples: ["impulse(10).out()"],
  ins: [
    { name: "freq", default: 0 },
    { name: "phase", default: 0 },
  ],
  compile: ({ vars: [freq = 0, phase = 0], ...meta }) =>
    langs[meta.lang].defUgen(meta, freq, phase),
});

let saw = M("saw", {
  ugen: "SawOsc",
  tags: ["regular", "waveform", "source"],
  description: "Sawtooth wave oscillator with anti aliasing",
  examples: ["saw(110).mul(.5).out()"],
  ins: [{ name: "freq", default: 0 }],
  compile: ({ vars: [freq = 0], ...meta }) =>
    langs[meta.lang].defUgen(meta, freq),
});

let zaw = M("zaw", {
  ugen: "ZawOsc",
  tags: ["regular", "waveform", "source"],
  description:
    "Sawtooth wave oscillator with sharp edges. Use saw for anti aliased variant.",
  examples: ["zaw(110).mul(.5).out()"],
  ins: [{ name: "freq", default: 0 }],
  compile: ({ vars: [freq = 0], ...meta }) =>
    langs[meta.lang].defUgen(meta, freq),
});

let sine = M("sine", {
  tags: ["regular", "waveform", "source"],
  ugen: "SineOsc",
  description: "Sine wave oscillator",
  examples: ["sine(220).out()"],
  ins: [
    { name: "freq", default: 0 },
    { name: "sync", default: 0, description: "sync input" },
    { name: "phase", default: 0, description: "phase offset" },
  ],
  compile: ({ vars: [freq = 0, sync = 0, phase = 0], ...meta }) =>
    langs[meta.lang].defUgen(meta, freq, sync, phase),
});
let tri = M("tri", {
  ugen: "TriOsc",
  tags: ["regular", "waveform", "source"],
  description: "Triangle wave oscillator",
  examples: ["tri(220).out()"],
  ins: [{ name: "freq", default: 0 }],
  compile: ({ vars: [freq = 0], ...meta }) =>
    langs[meta.lang].defUgen(meta, freq),
});

let pulse = M("pulse", {
  ugen: "PulseOsc",
  tags: ["regular", "waveform", "source"],
  description: "Pulse wave oscillator",
  examples: ["pulse(220, sine(.1).range(.1,.5)).mul(.5).out()"],
  ins: [
    { name: "freq", default: 0 },
    { name: "pw", default: 0.5, description: "pulse width 0 - 1" },
  ],
  compile: ({ vars: [freq = 0, pw = 0.5], ...meta }) =>
    langs[meta.lang].defUgen(meta, freq, pw),
});

let slide = M("slide", {
  ugen: "Slide",
  tags: ["fx"],
  internal: true,
  description: "Slide/portamento node",
  examples: [
    `impulse(2).seq(55,110,220,330)
.slide(4).sine().out()`,
  ],
  ins: [
    { name: "in", default: 0 },
    { name: "rate", default: 1 },
  ],
  compile: ({ vars: [input = 0, rate = 1], ...meta }) =>
    langs[meta.lang].defUgen(meta, input, rate),
});
let lag = M("lag", {
  ugen: "Lag",
  tags: ["fx"],
  description: "Smoothes a signal. Good for slide / portamento effects.",
  examples: [
    `impulse(2).seq(220,330,440,550)
.lag(.4).sine().out()`,
  ],
  ins: [
    { name: "in", default: 0 },
    { name: "rate", default: 1, description: "60 dB lag time in seconds" },
  ],
  compile: ({ vars: [input = 0, rate = 1], ...meta }) =>
    langs[meta.lang].defUgen(meta, input, rate),
});

let slew = M("slew", {
  ugen: "Slew",
  tags: ["fx"],
  description:
    "Limits the slope of an input signal. The slope is expressed in units per second.",
  examples: [`pulse(800).slew(4000, 4000).out()`],
  ins: [
    { name: "in", default: 0 },
    {
      name: "up",
      default: 1,
      description: "Maximum upward slope in units per second",
    },
    {
      name: "dn",
      default: 1,
      description: "Maximum downward slope in units per second",
    },
  ],
  compile: ({ vars: [input = 0, up = 1, dn = 1], ...meta }) =>
    langs[meta.lang].defUgen(meta, input, up, dn),
});
let filter = M("filter", {
  ugen: "Filter",
  tags: ["fx", "filter"],
  internal: true,
  description: "Two-pole low-pass filter",
  examples: [`saw(55).lpf( sine(1).range(.4,.8) ).out()`],
  ins: [
    { name: "in", default: 0 },
    { name: "cutoff", default: 1 },
    { name: "reso", default: 0 },
  ],
  compile: ({ vars: [input = 0, cutoff = 1, reso = 0], ...meta }) =>
    langs[meta.lang].defUgen(meta, input, cutoff, reso),
});
let fold = M("fold", {
  ugen: "Fold",
  tags: ["fx", "distortion", "limiter"],
  description: 'Distort incoming audio signal by "folding"',
  examples: [
    `sine(55)
.fold( sine(.5).range(0.2,4) )
.out()`,
  ],
  ins: [
    { name: "in", default: 0 },
    { name: "rate", default: 0 },
  ],
  compile: ({ vars: [input = 0, rate = 0], ...meta }) =>
    langs[meta.lang].defUgen(meta, input, rate),
});
let seq = M("seq", {
  ugen: "Sequence",
  tags: ["sequencer"],
  description: "Trigger controlled sequencer",
  examples: [
    `impulse(2).seq(220,330,440,550)
.sine().out()`,
  ],
  ins: [
    { name: "trig", default: 0 },
    { name: "step", default: 0, dynamic: true, description: "step inputs" },
    // 1-Infinity of steps
  ],
  compile: ({ vars, ...meta }) => langs[meta.lang].defUgen(meta, ...vars),
});
let delay = M("delay", {
  ugen: "Delay",
  tags: ["fx"],
  description: "Delay line node",
  examples: [
    `impulse(1).ad(.01,.2).mul(sine(220))
.add(x=>x.delay(.1).mul(.8)).out()`,
  ],
  ins: [
    { name: "in", default: 0 },
    { name: "time", default: 0 },
  ],
  compile: ({ vars: [input = 0, time = 0], ...meta }) =>
    langs[meta.lang].defUgen(meta, input, time),
});
let hold = M("hold", {
  ugen: "Hold",
  tags: ["fx"],
  description: "Sample and hold",
  examples: [
    `noise().hold(impulse(2))
.range(220,880).sine().out()`,
  ],
  ins: [
    { name: "in", default: 0 },
    { name: "trig", default: 0 },
  ],
  compile: ({ vars: [input = 0, trig = 0], ...meta }) =>
    langs[meta.lang].defUgen(meta, input, trig),
});
/*export let midin = registerNode("MidiIn",{
    ins: [],
});*/
let midifreq = M("midifreq", {
  ugen: "MidiFreq",
  tags: ["external", "midi"],
  description:
    "Outputs frequency of midi note in. Multiple instances will do voice allocation",
  examples: [`midifreq().sine().out()`],
  ins: [
    {
      name: "channel",
      default: -1,
      description: "Channel filter. Defaults to all channels",
    },
  ],
  compile: ({ vars: [channel = -1], ...meta }) =>
    langs[meta.lang].defUgen(meta, channel),
});
let midigate = M("midigate", {
  ugen: "MidiGate",
  tags: ["external", "midi"],
  description:
    "outputs gate of midi note in. Multiple instances will do voice allocation",
  examples: [`midigate().lag(1).mul(sine(220)).out()`],
  ins: [{ name: "channel", default: -1 }],
  compile: ({ vars: [channel = -1], ...meta }) =>
    langs[meta.lang].defUgen(meta, channel),
});
let midivel = M("midivel", {
  ugen: "MidiVel",
  tags: ["external", "midi"],
  description:
    "outputs velocity of midi note in. Multiple instances will do voice allocation",
  examples: [
    `midigate().ar(0.01,0.2).mul(saw(midifreq())).mul(midivel()).mul(.8).out()`,
  ],
  ins: [{ name: "channel", default: -1 }],
  compile: ({ vars: [channel = -1], ...meta }) =>
    langs[meta.lang].defUgen(meta, channel),
});
let midicc = M("midicc", {
  ugen: "MidiCC",
  tags: ["external", "midi"],
  description:
    "Outputs bipolar value of given midi cc number. initValue can be set to be the output before getting first cc message.",
  examples: [`midicc(74).range(100,200).sine().out()`],
  ins: [
    { name: "ccnumber", default: -1 },
    { name: "channel", default: -1 },
    { name: "initValue", default: -1 }, // could not name it "default" because syntax error
  ],
  compile: ({ vars: [ccnumber = -1, channel = -1], ...meta }) =>
    langs[meta.lang].defUgen(meta, ccnumber, channel),
});

let cc = M("cc", {
  ugen: "CC",
  tags: ["external"],
  description: "CC control",
  ins: [
    { name: "id", default: 0 },
    { name: "value", default: 0 },
  ],
  compile: ({ vars: [id], ...meta }) => {
    return langs[meta.lang].defUgen(meta, id);
  },
});

let audioin = M("audioin", {
  ugen: "AudioIn",
  tags: ["source", "external"],
  description: "External Audio Input, depends on your system input",
  examples: [`audioin().add(x=>x.delay(.1).mul(.8)).out()`],
  ins: [],
  compile: (meta) => langs[meta.lang].defUgen(meta, "input"),
});

// non-audio nodes
let log = M("log", {
  tags: ["math"],
  description: "calculates the logarithm (base 10) of the input signal",
  ins: [{ name: "in" }],
  compile: ({ vars: [input = 0], name, lang }) =>
    langs[lang].def(name, langs[lang].log(input)),
});
let exp = M("exp", {
  tags: ["math"],
  description: "raises e to the power of the input signal",
  ins: [{ name: "in" }],
  compile: ({ vars: [input = 0], name, lang }) =>
    langs[lang].def(name, langs[lang].exp(input)),
});
let pow = M("pow", {
  tags: ["math"],
  description: "raises the input to the given power",
  ins: [{ name: "in" }, { name: "power" }],
  compile: ({ vars: [input = 0, power = 1], name, lang }) =>
    langs[lang].def(name, langs[lang].pow(input, power)),
});
let sin = M("sin", {
  tags: ["math"],
  description: "calculates the sine of the input signal",
  ins: [{ name: "in" }],
  compile: ({ vars: [input = 0], name, lang }) =>
    langs[lang].def(name, langs[lang].defSin(input)),
});
let cos = M("cos", {
  tags: ["math"],
  description: "calculates the cosine of the input signal",
  ins: [{ name: "in" }],
  compile: ({ vars: [input = 0], name, lang }) =>
    langs[lang].def(name, langs[lang].defCos(input)),
});
let tan = M("tan", {
  tags: ["math"],
  description: "calculates the tan of the input signal",
  ins: [{ name: "in" }],
  compile: ({ vars: [input = 0], name, lang }) =>
    langs[lang].def(name, langs[lang].defTan(input)),
});
let acos = M("acos", {
  tags: ["math"],
  description: "calculates the acos of the input signal",
  ins: [{ name: "in" }],
  compile: ({ vars: [input = 0], name, lang }) =>
    langs[lang].def(name, langs[lang].defAcos(input)),
});
let asin = M("asin", {
  tags: ["math"],
  description: "calculates the asin of the input signal",
  ins: [{ name: "in" }],
  compile: ({ vars: [input = 0], name, lang }) =>
    langs[lang].def(name, langs[lang].defAsin(input)),
});
let atan = M("atan", {
  tags: ["math"],
  description: "calculates the atan of the input signal",
  ins: [{ name: "in" }],
  compile: ({ vars: [input = 0], name, lang }) =>
    langs[lang].def(name, langs[lang].defAtan(input)),
});
let mul = M("mul", {
  tags: ["math"],
  description: "Multiplies the given signals.",
  examples: [`sine(220).mul( sine(4).range(.25,1) ).out()`],
  ins: [{ name: "in", dynamic: true }],
  compile: ({ vars, name, lang }) =>
    langs[lang].def(name, vars.join(" * ") || 0),
});
let add$1 = M("add", {
  tags: ["math"],
  description: "sums the given signals",
  examples: [`n([0,3,7,10]).add(60).midinote().sine().mix(2).out()`],
  ins: [{ name: "in", dynamic: true }],
  compile: ({ vars, name, lang }) =>
    langs[lang].def(name, vars.join(" + ") || 0),
});
let div = M("div", {
  tags: ["math"],
  description: "adds the given signals",
  ins: [{ name: "in", dynamic: true }],
  compile: ({ vars, name, lang }) =>
    langs[lang].def(name, vars.join(" / ") || 0),
});
let sub = M("sub", {
  tags: ["math"],
  description: "subtracts the given signals",
  ins: [{ name: "in", dynamic: true }],
  compile: ({ vars, name, lang }) =>
    langs[lang].def(name, vars.join(" - ") || 0),
});
let mod = M("mod", {
  tags: ["math"],
  description: "calculates the modulo",
  examples: [`add(x=>x.add(.003).mod(1)).out()`],
  ins: [{ name: "in" }, { name: "modulo" }],
  compile: ({ vars, name, lang }) =>
    langs[lang].def(name, langs[lang].mod(...vars) || 0),
});
let abs = M("abs", {
  tags: ["math"],
  description: "returns the absolute value of the signal",
  ins: [{ name: "in" }],
  examples: [`sine(440).abs().out()`],
  compile: ({ vars: [input = 0], name, lang }) =>
    langs[lang].def(name, langs[lang].abs(input)),
});
let round = M("round", {
  tags: ["math"],
  description: "Rounds the signal to the nearest integer",
  ins: [{ name: "in" }],
  examples: [`sine(440.5).round().out()`],
  compile: ({ vars: [input = 0], name, lang }) =>
    langs[lang].def(name, langs[lang].round(input)),
});
let clamp = M("clamp", {
  tags: ["math"],
  description: "Clamps the signal to stay within the given range",
  ins: [{ name: "in" }, { name: "min" }, { name: "max" }],
  examples: [`sine(440.5).clamp(-.6,.6).out()`],
  compile: ({ vars: [input = 0, min = -1, max = 1], name, lang }) => {
    const minV = langs[lang].min(min, max);
    const maxV = langs[lang].max(min, max);
    const clamped = langs[lang].min(langs[lang].max(input, minV), maxV);
    return langs[lang].def(name, clamped);
  },
});
let floor = M("floor", {
  tags: ["math"],
  description: "Rounds the signal down",
  ins: [{ name: "in" }],
  examples: [`sine(440.5).floor().out()`],
  compile: ({ vars: [input = 0], name, lang }) =>
    langs[lang].def(name, langs[lang].floor(input)),
});
let ceil = M("ceil", {
  tags: ["math"],
  description: "Rounds the signal up",
  ins: [{ name: "in" }],
  examples: [`sine(440.5).ceil().out()`],
  compile: ({ vars: [input = 0], name, lang }) =>
    langs[lang].def(name, langs[lang].ceil(input)),
});
let sign = M("sign", {
  tags: ["math"],
  description: "Returns 1 if positive and -1 if negative. uses Math.sign",
  ins: [{ name: "in" }],
  examples: [`sine(440.5).ceil().out()`],
  compile: ({ vars: [input = 0], name, lang }) =>
    langs[lang].def(name, langs[lang].sign(input)),
});
let min = M("min", {
  tags: ["math"],
  description: "returns the minimum of the given signals",
  examples: [
    `impulse(4).apply(x => min(x.seq(0,3,2), x.seq(0,7,0,5,0)).add(48).midinote().sine()).out()`,
  ],
  ins: [{ name: "in", dynamic: true }],
  compile: ({ vars, name, lang }) =>
    langs[lang].def(name, vars.reduce(langs[lang].min) || 0),
});
let max = M("max", {
  tags: ["math"],
  description: "returns the maximum of the given signals",
  examples: [
    `impulse(4).apply(x => max(x.seq(0,3,2), x.seq(0,7,0,5,0)).add(48).midinote().sine()).out()`,
  ],
  ins: [{ name: "in", dynamic: true }],
  compile: ({ vars, name, lang }) =>
    langs[lang].def(name, vars.reduce(langs[lang].max) || 0),
});
let argmin = M("argmin", {
  tags: ["math"],
  description: "returns the index of the minimum of the given signals",
  examples: [
    `argmin(saw(1), saw(3), saw(5)).mul(12).add(48).midinote().sine().out()`,
  ],
  ins: [{ name: "in", dynamic: true }],
  compile: ({ vars, name, lang }) =>
    langs[lang].def(
      name,
      langs[lang].pair_b(
        vars.map(langs[lang].pair_make).reduce(langs[lang].pair_a_min)
      ) || 0
    ),
});
let argmax = M("argmax", {
  tags: ["math"],
  description: "returns the index of the maximum of the given signals",
  examples: [
    `argmax(saw(1), saw(3), saw(5)).mul(12).add(48).midinote().sine().out()`,
  ],
  ins: [{ name: "in", dynamic: true }],
  compile: ({ vars, name, lang }) =>
    langs[lang].def(
      name,
      langs[lang].pair_b(
        vars.map(langs[lang].pair_make).reduce(langs[lang].pair_a_max)
      ) || 0
    ),
});
let greater = M("greater", {
  tags: ["logic"],
  description: "returns 1 if input is greater then threshold",
  ins: [{ name: "in" }, { name: "threshold" }],
  examples: [
    `greater(sine(1),0)
.bipolar().range(100,200)
.sine().out()`,
  ],
  compile: ({ vars: [a = 0, b = 0], name, lang }) =>
    langs[lang].def(name, `${a} > ${b}`),
});
let lower = M("lower", {
  tags: ["logic"],
  description: "returns 1 if input is lower then threshold",
  ins: [{ name: "in" }, { name: "threshold" }],
  examples: [
    `lower(sine(1),0)
.bipolar().range(100,200)
.sine().out()`,
  ],
  compile: ({ vars: [a = 0, b = 0], name, lang }) =>
    langs[lang].def(name, `${a} < ${b}`),
});
let gt = greater;
let lt = lower;
let xor = M("xor", {
  tags: ["logic"],
  description: "returns 1 if exactly one of the inputs is 1",
  ins: [{ name: "a" }, { name: "b" }],
  compile: ({ vars: [a = 0, b = 0], name, lang }) =>
    langs[lang].def(name, `${a} != ${b} ? 1 : 0`),
});
let and = M("and", {
  tags: ["logic"],
  description: "returns 1 if both inputs are 1",
  ins: [{ name: "a" }, { name: "b" }],
  compile: ({ vars: [a = 0, b = 0], name, lang }) =>
    langs[lang].def(name, `${a} && ${b} ? 1 : 0`),
});
let or = M("or", {
  tags: ["logic"],
  description: "returns 1 if one or both inputs are 1",
  ins: [{ name: "a" }, { name: "b" }],
  compile: ({ vars: [a = 0, b = 0], name, lang }) =>
    langs[lang].def(name, `${a} || ${b} ? 1 : 0`),
});
let not = M("not", {
  tags: ["logic"],
  description: "returns 1 if input is 0, otherwise 0",
  ins: [{ name: "in" }],
  compile: ({ vars: [input = 0], name, lang }) =>
    langs[lang].def(name, `(${input} === 0 ? 1 : 0)`),
});
let bool = M("bool", {
  tags: ["logic"],
  description: "returns 1 signal is non zero. inspired by genish",
  ins: [{ name: "a" }],
  compile: ({ vars: [a = 0], name, lang }) =>
    langs[lang].def(name, `(${a} === 0 ? 0 : 1)`),
});
let ifelse = M("ifelse", {
  tags: ["logic"],
  description: "if control is 1, a is returned, otherwise b",
  ins: [{ name: "control" }, { name: "a" }, { name: "b" }],
  compile: ({ vars: [control = 0, a = 0, b = 0], name, lang }) =>
    langs[lang].def(name, `(${control} === 1 ? ${a} : ${b})`),
  examples: [`ifelse(pulse(1), sine(220), sine(330)).out()`],
});
let range = M("range", {
  tags: ["math"],
  description: "Scales the incoming bipolar value to the given range.",
  examples: [`sine(.5).range(.25,1).mul(sine(440)).out()`],
  ins: [{ name: "in" }, { name: "min" }, { name: "max" }],
  compile: ({ vars, name, lang }) => {
    const [bipolar, min, max, curve = 1] = vars;
    // bipolar [-1,1] to unipolar [0,1] => (v+1)/2
    const unipolar = `((${bipolar} + 1) * 0.5)`;
    const shaped = curve === 1 ? unipolar : langs[lang].pow(unipolar, curve);
    return langs[lang].def(name, `${shaped} * (${max} - ${min}) + ${min}`);
  },
});

let remap = M("remap", {
  ugen: "Remap",
  tags: ["math"],
  description: "Remaps input from one value range to another",
  ins: [
    { name: "in" },
    { name: "inmin" },
    { name: "inmax" },
    { name: "outmin" },
    { name: "outmax" },
  ],
  // examples: [`sine(440).abs().out()`],
  compile: ({
    vars: [input = 0, inmin = -1, inmax = 1, outmin = -1, outmax = 1],
    ...meta
  }) => langs[meta.lang].defUgen(meta, input, inmin, inmax, outmin, outmax),
});

let thru = M("thru", {
  compile: ({ name, vars, lang }) => langs[lang].def(name, vars[0], "thru"),
});

let rangex = L(
  "rangex",
  (sig, min, max) => {
    let logmin = log(min);
    let range = log(max).sub(logmin);
    let uni = sig.unipolar();
    let l = uni.mul(range).add(logmin);
    return exp(l);
  },
  {
    tags: ["math"],
    description: "exponential range",
    ins: [{ name: "in" }, { name: "min" }, { name: "max" }],
    examples: [`sine([1,3]).rangex(100, 2e3).sine().out()`],
  }
);

let midinote = M("midinote", {
  compile: ({ vars: [note], name, lang }) =>
    langs[lang].def(name, langs[lang].midinote(note)),
  tags: ["math"],
  description: "convert midi number to frequency",
  ins: [{ name: "midi" }],
  examples: [
    `impulse(4).seq(0,3,7,12).add(60)
.midinote().sine().out()`,
  ],
});

let src = M("src", {
  internal: true,
  compile: ({ vars: [id = 0], name, lang, ...meta }) => {
    return langs[lang].def(name, meta.getSource(id), `read source ${id}`);
  },
});

let output = M("output", {
  internal: true,
  ugen: "Output",
  compile: ({ vars: [input, id = 0], name, lang, ...meta }) => {
    const o = meta.getOutput(id);
    const s = meta.getSource(id);
    // o = output register, used for playback
    // s = source register, used for feedback
    // an output adds to the existing o register + sets the s register
    // the o register is cleared before each loop, so we write the same value to the s register
    // the s register is used by src to read the last output
    return [
      langs[lang].def(o, [o, input].join(" + "), `+ output ${id}`),
      langs[lang].def(s, o, `write source ${id}`),
    ].join("\n");
  },
});

let poly$1 = M("poly");
let PI = g(Math.PI);

let fork = w(
  "fork",
  (input, times = 1) =>
    poly$1(...Array.from({ length: times }, () => input.clone())),
  {
    ins: [{ name: "in" }, { name: "times" }],
    tags: ["multi-channel"],
    description: "split the signal into n channels",
    examples: [`dust(4).fork(2).adsr(.1).mul(sine(220)).out()`],
  }
);

let perc = L("perc", (gate, decay) => gate.adsr(0, 0, 1, decay), {
  tags: ["envelope"],
  description: "percussive envelope. usable with triggers or gates",
  ins: [{ name: "gate" }, { name: "release" }],
  examples: [`impulse(4).perc(.1).mul( pink() ).out()`],
});

let hpf = L(
  "hpf",
  (input, cutoff, resonance = 0) => input.sub(input.lpf(cutoff, resonance)),
  {
    ins: [{ name: "in" }, { name: "cutoff" }, { name: "reso" }],
    description: "high pass filter",
    tags: ["fx", "filter"],
    examples: [`tri([220,331,442]).mix().hpf(sine(.5).range(0,.9)).out()`],
  }
);
let lpf = L("lpf", filter, {
  ins: [{ name: "in" }, { name: "cutoff" }, { name: "reso" }],
  description: "low pass filter",
  tags: ["fx", "filter"],
  examples: [`saw(55).lpf( sine(1).range(.4,.8) ).out()`],
}); // alias

let bpf = M("bpf", {
  ugen: "BPF",
  ins: [{ name: "in" }, { name: "cutoff" }, { name: "reso" }],
  description: "high pass filter",
  tags: ["fx", "filter"],
  compile: ({ vars: [input = 0, cutoff = 1, reso = 0], ...meta }) =>
    langs[meta.lang].defUgen(meta, input, cutoff, reso),
});

let lfnoise = L("lfnoise", (freq) => noise().hold(impulse(freq)), {
  ins: [{ name: "freq" }],
  description: "low frequency stepped noise.",
  tags: ["regular", "noise"],
  examples: [`lfnoise(4).range(200,800).sine().out()`],
});

let bipolar = L(
  "bipolar",
  (unipolar) => g(unipolar).mul(2).sub(1),
  {
    ins: [{ name: "in" }],
    description: "convert unipolar [0,1] signal to bipolar [-1,1]",
    tags: ["math"],
    // examples: [], // tbd
  }
);
let unipolar = L(
  "unipolar",
  (bipolar) => g(bipolar).add(1).div(2),
  {
    ins: [{ name: "in" }],
    description: "convert bipolar [-1,1] signal to unipolar [0,1]",
    tags: ["math"],
    // examples: [], // tbd
  }
);

// modules currently don't support returning a poly node because it won't get resolved (too late)
let pan = L(
  "pan",
  (input, pos) => {
    // (pos+1)/2 * PI/2 = (pos+1) * PI * 0.25
    // n(pos).unipolar().mul(PI).div(2)
    // n(pos).add(1).div(2).mul(PI).div(2)
    pos = g(pos).add(1).mul(PI, 0.25);
    return input.mul([cos(pos), sin(pos)]); // this returns a poly which doesn't work with module
  },
  {
    ins: [
      { name: "in" },
      {
        name: "pos",
        description: "bipolar position: -1 = left, 0 = center, 1 = right",
      },
    ],
    description: "pans signal to stereo position. splits signal path in 2",
    tags: ["multi-channel"],
    examples: [`sine(220).pan(sine(.25)).out()`],
  }
);

let pick = M("pick", {
  tags: ["multi-channel"],
  ugen: "Pick",
  description: "Pick",
  ins: [{ name: "index" }, { name: "inputs", dynamic: true }],
  description: "picks input of given index",
  examples: [
    `sine(.25).range(0,2).round()
.pick(...sine([220,330,440]).ins)
.out()`,
  ],
  compile: ({ vars, ...meta }) => langs[meta.lang].defUgen(meta, ...vars),
});

let clip = M("clip", {
  tags: ["fx"],
  ugen: "Clip",
  description: "Hard limits the signal between lo and hi.",
  ins: [{ name: "input" }, { name: "lo" }, { name: "hi" }],
  compile: ({ vars: [input = 0, lo = -1, hi = 1], ...meta }) =>
    langs[meta.lang].defUgen(meta, input, lo, hi),
});

let trig = M("trig", {
  tags: ["trigger"],
  ugen: "Trig",
  description:
    "Emits a trigger impulse whenever the signal becomes positive. Useful to turn gates into triggers.",
  ins: [
    { name: "input", default: 0 },
    { name: "lo", default: -1 },
    { name: "hi", default: 1 },
  ],
  compile: ({ vars: [input = 0, lo = -1, hi = 1], ...meta }) =>
    langs[meta.lang].defUgen(meta, input, lo, hi),
  examples: [
    `pulse(2)
.trig() // comment out to hear difference
.ar(.01,.2)
.mul(sine(200)).out()`,
  ],
});

let qf = M("qf", {
  tags: ["fx", "filter"],
  ugen: "BiquadFilter",
  description: "biQuad Filter.",
  ins: [
    { name: "input", default: 0 },
    {
      name: "type",
      default: 0,
      description:
        "filter type: 0 = lowpass, 1 = highpass, 2 = band pass, 3 = notch, 4 = allpass, 5 = peaking, 6 = lowshelf, 7 = highshelf",
    },
    { name: "freq", default: 500, description: "filter cutoff in Hz" },
    { name: "q", default: 1, description: "q factor" },
    { name: "gain", default: 1 },
  ],
  compile: ({ vars, ...meta }) => langs[meta.lang].defUgen(meta, ...vars),
  examples: [
    `pink()
.qf(
 impulse(.5).seq(0,1,2,3,4,5,6,7), // type
  tri(0.5).rangex(100, 8000),  // freq
 10, // Q
 1, // gain (only relevant for types 5-7)
).div(4).out();`,
  ],
});

let qlpf = w(
  "qlpf",
  (input, freq, q = 10) => input.qf(0, freq, q),
  {
    description: "biQuad Low Pass Filter",
    ins: [
      { name: "input" },
      { name: "freq" },
      { name: "q", description: "resonance" },
    ],
    tags: ["fx", "filter"],
    examples: [
      `pink().qlpf(
  tri(0.5).rangex(100, 8000), // cutoff freq
  10 // Q
).out()`,
    ],
  }
);

let qhpf = w(
  "qhpf",
  (input, freq, q = 10) => input.qf(1, freq, q),
  {
    description: "biQuad High pass filter",
    ins: [
      { name: "input" },
      { name: "freq" },
      { name: "q", description: "resonance" },
    ],
    tags: ["fx", "filter"],
    examples: [
      `pink().qhpf(
  tri(0.5).rangex(100, 8000), // cutoff freq
  10 // Q
).out()`,
    ],
  }
);

let qbpf = w(
  "qbpf",
  (input, freq, q = 10) => input.qf(2, freq, q),
  {
    description: "biQuad Band Pass Filter",
    ins: [
      { name: "input" },
      { name: "freq" },
      { name: "q", description: "resonance" },
    ],
    tags: ["fx", "filter"],
    examples: [
      `pink().qbpf(
  tri(0.5).rangex(100, 8000), // cutoff freq
  10 // Q
).out()`,
    ],
  }
);

let qnf = w(
  "qnf",
  (input, freq, q = 10) => input.qf(3, freq, q),
  {
    description: "biQuad Notch Filter",
    ins: [
      { name: "input" },
      { name: "freq" },
      { name: "q", description: "resonance" },
    ],
    tags: ["fx", "filter"],
    examples: [
      `pink().qnf(
  tri(0.5).rangex(100, 8000), // cutoff freq
  10 // Q
).out()`,
    ],
  }
);

let qapf = w(
  "qapf",
  (input, freq, q = 10) => input.qf(3, freq, q),
  {
    description: "biQuad All Pass Filter",
    ins: [
      { name: "input" },
      { name: "freq" },
      { name: "q", description: "resonance" },
    ],
    tags: ["fx", "filter"],
    examples: [
      `impulse(1).qapf(
  tri(0.5).rangex(100, 8000), // cutoff freq
  10 // Q
).out()`,
    ],
  }
);

let split = w(
  "split",
  (input, fn) => {
    if (input.type !== "poly") {
      return fn([input]);
    }
    return fn(input.ins);
  },
  {
    ins: [{ name: "input" }, { name: "fn" }],
    tags: ["multi-channel"],
    description:
      "apply fn to an array of signals, one for each channel in input",
    examples: [`sine([220,330,550]).split(chs => add(...chs)).out()`],
  }
);

let mix = w(
  "mix",
  (input, channels = 1) => {
    if (![1, 2].includes(channels)) {
      channels = 2;
      console.warn("mix only supports 1 or 2 channels atm.. falling back to 2");
    }
    if (input.type !== "poly") {
      return input;
    }
    if (channels === 2) {
      const panned = input.ins.map((inlet, i, ins) => {
        // we can do this at eval time: channels are fixed!
        const pos = (i / (ins.length - 1)) * 2 - 1;
        const deg = ((pos + 1) * Math.PI) / 4;
        const stereo = inlet.mul([Math.cos(deg), Math.sin(deg)]);
        return stereo.inherit(input);
      });
      return add$1(...panned);
    }
    input.ins = input.ins.map((inlet) => inlet.inherit(input));
    return d("mix").withIns(...input.ins);
  },
  {
    compile: ({ vars, name, lang }) =>
      langs[lang].def(name, `(${vars.join(" + ")})`),
    description: `mixes down multiple channels. Useful to make sure you get a mono or stereo signal out at the end. 
When mixing down to 2 channels, the input channels are equally distributed over the stereo image, e.g. 3 channels are panned [-1,0,1]`,
    ins: [
      { name: "in" },
      {
        name: "channels",
        default: 1,
        description: "how many channels to mix down to. Only supports 1 and 2",
      },
    ],
    tags: ["multi-channel"],
    examples: [`sine([220,330,440]).mix(2).out()`],
  }
);

// legacy...
o.prototype.feedback = function (fn) {
  return this.add(fn);
};
let feedback = (fn) => add$1(fn);

// todo: remaining noisecraft nodes
// ClockOut, Scope, BitCrush?

/* Scope: {
    ins: [{ name: "", default: 0 }],
    sendRate: 20,
    sendSize: 5,
    historyLen: 150,
  }, */

// no-widget fallback
let B = g;
let _ = g;

let _mouseX = L("mouseX", () => cc("mouseX"), {
  ins: [],
  description: "X position of mouse, bipolar range",
  tags: ["external"],
  examples: [`mouseX.range(100,800).sine().out()`],
});
let mouseX = _mouseX();
let _mouseY = L("mouseY", () => cc("mouseY"), {
  ins: [],
  description: "Y position of mouse, bipolar range",
  tags: ["external"],
  examples: [`mouseY.range(800,100).sine().out()`],
});
let mouseY = _mouseY();

let scope = w(
  "scope",
  (input, id) => {
    let channels = 1;
    if (input.type === "poly") {
      channels = input.ins.length;
    }
    const node = getNode("scope", input, id, channels);
    if (node.type !== "poly") {
      // always channel 0 when not poly
      node.ins.push({ type: "n", value: 0, ins: [] });
      return node;
    }
    // push channel index as argument for each scope channel
    node.ins.forEach((n, i) => n.ins.push({ type: "n", value: i, ins: [] }));
    return node;
  },
  {
    ugen: "Scope",
    description:
      "renders an an oscilloscope of the current point in the graph. expects values between -1 and 1. warning: this feature is still experimental! when using it, make sure to not switch tabs, as it might fry your browser.",
    compile: ({ vars: [input, id, channels, channel], ...meta }) => {
      return defUgen$1(meta, input, id, channels, channel);
    },
  }
);

const units = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  B,
  PI,
  _,
  abs,
  acos,
  ad,
  add: add$1,
  adsr,
  and,
  ar,
  argmax,
  argmin,
  asin,
  atan,
  audioin,
  bipolar,
  bool,
  bpf,
  brown,
  bytebeat,
  cc,
  ceil,
  clamp,
  clip,
  clock,
  clockdiv,
  cos,
  delay,
  distort,
  div,
  dust,
  exp,
  feedback,
  filter,
  floatbeat,
  floor,
  fold,
  fork,
  greater,
  gt,
  hold,
  hpf,
  ifelse,
  impulse,
  lag,
  lfnoise,
  log,
  lower,
  lpf,
  lt,
  max,
  midicc,
  midifreq,
  midigate,
  midinote,
  midivel,
  min,
  mix,
  mod,
  mouseX,
  mouseY,
  mul,
  noise,
  not,
  or,
  output,
  pan,
  perc,
  pick,
  pink,
  poly: poly$1,
  pow,
  pulse,
  qapf,
  qbpf,
  qf,
  qhpf,
  qlpf,
  qnf,
  range,
  rangex,
  raw,
  registerUgen,
  remap,
  rng,
  round,
  saw,
  scope,
  seq,
  sign,
  sin,
  sine,
  slew,
  slide,
  split,
  src,
  sub,
  tan,
  thru,
  time,
  tri,
  trig,
  unipolar,
  xor,
  zaw
}, Symbol.toStringTag, { value: 'Module' }));

const compileKabel = code => _$1(code, { ...graph, ...units }).compile({ log: false });

registerWorklet(workletUrl);

registerChainEffect('workletSrc', ({ audioContext, fx, value, chainID, start, gateEnd, releaseEnd }) => {
  const workletSrc = fx.workletSrc
    .replace(/\bpat\[(\d+)\]/g, (_, i) => fx.workletInputs[i])
    .replaceAll('sFreq', getFrequencyFromValue(value))
    .replaceAll('sGate', `cc('strudel-gate-${chainID}')`);
  const { src, ugens, registers } = compileKabel(workletSrc);
  const workletNode = getWorklet(audioContext, 'generic-processor', {}, { outputChannelCount: [2] });
  workletNode.port.postMessage({
    src,
    schema: { ugens, registers },
    start,
    gateEnd,
    end: releaseEnd,
  });
  return workletNode;
});
