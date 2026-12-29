"""Read single files out of the 15 GB MusiCorpus archive with range requests."""
import io, urllib.request
URL = 'https://lindat.mff.cuni.cz/repository/server/api/core/bitstreams/fdf9ba56-1854-45fc-a8d2-311dfb3ad8c3/content'
SIZE = 15096020798
class Remote(io.RawIOBase):
    BLOCK = 1 << 20
    def __init__(self): self.at, self.cache = 0, {}
    def seekable(self): return True
    def readable(self): return True
    def tell(self): return self.at
    def seek(self, offset, whence=0):
        self.at = offset + (0, self.at, SIZE)[whence]; return self.at
    def fetch(self, start, end):
        request = urllib.request.Request(URL, headers={'Range': f'bytes={start}-{end - 1}'})
        with urllib.request.urlopen(request, timeout=60) as answer:
            assert answer.status == 206, answer.status
            return answer.read()
    def readinto(self, buffer):
        block = self.at // self.BLOCK
        if block not in self.cache:
            self.cache[block] = self.fetch(block * self.BLOCK, min(SIZE, (block + 1) * self.BLOCK))
        data = self.cache[block][self.at % self.BLOCK:][:len(buffer)]
        buffer[:len(data)] = data; self.at += len(data); return len(data)
